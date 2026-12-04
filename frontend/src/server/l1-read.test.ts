import { describe, expect, it } from "vitest";
import { FINAL_TTL_MS, HEAD_TTL_MS, MAX_BATCH, STALE_MS, createL1Reader, handleL1Read } from "./l1-read";

type Call = { method: string; params: unknown[] };

/** A fake node: answers from `table`, records every call, can fail the first n calls with a status. */
function fakeNode(table: Record<string, unknown>, opts: { failFirst?: number; status?: number; delayMs?: number } = {}) {
  const calls: Call[] = [];
  let fails = opts.failFirst ?? 0;
  const fetchFn = (async (_url: string, init: RequestInit) => {
    const { method, params } = JSON.parse(init.body as string) as Call;
    calls.push({ method, params });
    if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
    if (fails > 0) {
      fails--;
      return new Response("rate limited", { status: opts.status ?? 429 });
    }
    const key = `${method}:${JSON.stringify(params)}`;
    const result = key in table ? table[key] : table[method];
    if (result instanceof Error) return Response.json({ jsonrpc: "2.0", id: 1, error: { code: 3, message: "execution reverted" } });
    return Response.json({ jsonrpc: "2.0", id: 1, result: result ?? null });
  }) as typeof fetch;
  return { fetch: fetchFn, calls };
}

function setup(node: ReturnType<typeof fakeNode>) {
  let t = 1_000_000;
  const slept: number[] = [];
  const reader = createL1Reader({
    upstream: "https://node.example/rpc",
    fetch: node.fetch,
    now: () => t,
    sleep: async (ms) => {
      slept.push(ms);
      t += ms;
    },
  });
  return { reader, slept, advance: (ms: number) => (t += ms) };
}

const req = (method: string, params: unknown[] = [], id: number | string = 1) => ({ jsonrpc: "2.0" as const, id, method, params });

describe("/api/l1 read proxy", () => {
  it("passes only read methods and keeps each request's id", async () => {
    const node = fakeNode({ eth_chainId: "0x588cb" });
    const { reader } = setup(node);
    const out = await handleL1Read(
      [req("eth_chainId", [], 7), req("eth_sendRawTransaction", ["0xdead"], 8), req("eth_sendTransaction", [{}], "x"), { id: 9, method: "eth_call" }],
      reader,
    );
    expect(out).toEqual([
      { jsonrpc: "2.0", id: 7, result: "0x588cb" },
      { jsonrpc: "2.0", id: 8, error: { code: -32601, message: expect.stringContaining("only reads") } },
      { jsonrpc: "2.0", id: "x", error: { code: -32601, message: expect.stringContaining("only reads") } },
      { jsonrpc: "2.0", id: 9, error: { code: -32600, message: "Invalid JSON-RPC request." } },
    ]);
    expect(node.calls.map((c) => c.method)).toEqual(["eth_chainId"]);
  });

  it("rejects empty and oversized batches", async () => {
    const { reader } = setup(fakeNode({}));
    expect(await handleL1Read([], reader)).toBeNull();
    expect(await handleL1Read(Array.from({ length: MAX_BATCH + 1 }, (_, i) => req("eth_chainId", [], i)), reader)).toBeNull();
  });

  it("caches the head for HEAD_TTL and asks again after it", async () => {
    const node = fakeNode({ eth_blockNumber: "0x20" });
    const { reader, advance } = setup(node);
    await reader.answer(req("eth_blockNumber"));
    await reader.answer(req("eth_blockNumber"));
    expect(node.calls).toHaveLength(1);
    advance(HEAD_TTL_MS + 1);
    await reader.answer(req("eth_blockNumber"));
    expect(node.calls).toHaveLength(2);
  });

  it("keeps answers fixed by a block at or below the head for FINAL_TTL, and latest ones for HEAD_TTL", async () => {
    const logsSettled = req("eth_getLogs", [{ address: "0xb", fromBlock: "0x8", toBlock: "0x10" }]);
    const logsLatest = req("eth_getLogs", [{ address: "0xb", fromBlock: "0x8", toBlock: "latest" }]);
    const logsAhead = req("eth_getLogs", [{ address: "0xb", fromBlock: "0x8", toBlock: "0x99" }]);
    const node = fakeNode({ eth_blockNumber: "0x20", eth_getLogs: [] });
    const { reader, advance } = setup(node);
    await reader.answer(req("eth_blockNumber"));
    for (const r of [logsSettled, logsLatest, logsAhead]) await reader.answer(r);
    advance(HEAD_TTL_MS + 1);
    for (const r of [logsSettled, logsLatest, logsAhead]) await reader.answer(r);
    // settled: 1 call; latest and ahead of the head: 2 calls each
    expect(node.calls.filter((c) => c.method === "eth_getLogs")).toHaveLength(5);
    advance(FINAL_TTL_MS);
    await reader.answer(logsSettled);
    expect(node.calls.filter((c) => c.method === "eth_getLogs")).toHaveLength(6);
  });

  it("keeps a found receipt, but asks again soon for a missing one", async () => {
    const node = fakeNode({
      'eth_getTransactionReceipt:["0xaa"]': { blockNumber: "0x5", status: "0x1" },
      'eth_getTransactionReceipt:["0xbb"]': null,
    });
    const { reader, advance } = setup(node);
    await reader.answer(req("eth_getTransactionReceipt", ["0xaa"]));
    await reader.answer(req("eth_getTransactionReceipt", ["0xbb"]));
    advance(HEAD_TTL_MS);
    await reader.answer(req("eth_getTransactionReceipt", ["0xaa"]));
    await reader.answer(req("eth_getTransactionReceipt", ["0xbb"]));
    expect(node.calls.map((c) => c.params[0])).toEqual(["0xaa", "0xbb", "0xbb"]);
  });

  it("never caches a simulation (eth_call with from)", async () => {
    const node = fakeNode({ eth_call: "0x" });
    const { reader } = setup(node);
    const sim = req("eth_call", [{ from: "0x1", to: "0x2", data: "0x" }, "latest"]);
    await reader.answer(sim);
    await reader.answer(sim);
    expect(node.calls).toHaveLength(2);
  });

  it("caches a revert briefly (it is an answer), with the error passed through", async () => {
    const node = fakeNode({ eth_call: new Error("revert") });
    const { reader } = setup(node);
    const a = await reader.answer(req("eth_call", [{ to: "0x2", data: "0x" }, "latest"]));
    await reader.answer(req("eth_call", [{ to: "0x2", data: "0x" }, "latest"]));
    expect(a).toEqual({ error: { code: 3, message: "execution reverted" } });
    expect(node.calls).toHaveLength(1);
  });

  it("joins identical requests in flight into one upstream call", async () => {
    const node = fakeNode({ eth_getBalance: "0x10" }, { delayMs: 20 });
    const reader = createL1Reader({ upstream: "https://node.example/rpc", fetch: node.fetch });
    const r = req("eth_getBalance", ["0xabc", "latest"]);
    const out = await Promise.all(Array.from({ length: 25 }, () => reader.answer(r)));
    expect(out.every((a) => "result" in a && a.result === "0x10")).toBe(true);
    expect(node.calls).toHaveLength(1);
  });

  it("retries a 429 with backoff and then answers", async () => {
    const node = fakeNode({ eth_blockNumber: "0x20" }, { failFirst: 2, status: 429 });
    const { reader, slept } = setup(node);
    expect(await reader.answer(req("eth_blockNumber"))).toEqual({ result: "0x20" });
    expect(node.calls).toHaveLength(3);
    expect(slept.length).toBeGreaterThanOrEqual(2);
    expect(slept[0]).toBeGreaterThanOrEqual(300);
  });

  it("gives up after the retries with a readable -32005 and does not cache it", async () => {
    const node = fakeNode({ eth_blockNumber: "0x20" }, { failFirst: 5, status: 503 });
    const { reader } = setup(node);
    expect(await reader.answer(req("eth_blockNumber"))).toEqual({ error: { code: -32005, message: expect.stringContaining("busy") } });
    expect(await reader.answer(req("eth_blockNumber"))).toEqual({ result: "0x20" });
  });

  it("serves the last answer while the node refuses, and only up to STALE_MS old", async () => {
    let refuse = false;
    const calls: string[] = [];
    let t = 1_000_000;
    const fetchFn = (async (_u: string, init: RequestInit) => {
      calls.push(JSON.parse(init.body as string).method);
      return refuse ? new Response("", { status: 429 }) : Response.json({ jsonrpc: "2.0", id: 1, result: "0x10" });
    }) as typeof fetch;
    const reader = createL1Reader({ upstream: "u", fetch: fetchFn, now: () => t, sleep: async (ms) => void (t += ms) });
    const r = req("eth_getBalance", ["0xabc", "latest"]);
    expect(await reader.answer(r)).toEqual({ result: "0x10" });
    refuse = true;
    t += HEAD_TTL_MS + 1;
    // expired: the node is asked, refuses on every retry, and the stale answer comes back
    expect(await reader.answer(r)).toEqual({ result: "0x10" });
    const asked = calls.length;
    // while the node is paused, the stale answer is served without asking it again
    expect(await reader.answer(r)).toEqual({ result: "0x10" });
    expect(calls.length).toBe(asked);
    t += STALE_MS;
    expect(await reader.answer(r)).toEqual({ error: { code: -32005, message: expect.stringContaining("busy") } });
  });

  it("paces calls to the node after a burst", async () => {
    const node = fakeNode({ eth_getBalance: "0x1" });
    const { reader, slept } = setup(node);
    await Promise.all(Array.from({ length: 14 }, (_, i) => reader.answer(req("eth_getBalance", [`0x${i}`, "latest"]))));
    expect(node.calls).toHaveLength(14);
    // 10 go at once; the other 4 wait for tokens at 4 per second (about 1 s in total)
    expect(slept.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(900);
  });

  it("keeps the byte count in step when entries are replaced", async () => {
    const node = fakeNode({ eth_blockNumber: "0x20" });
    const { reader, advance } = setup(node);
    await reader.answer(req("eth_blockNumber"));
    const one = reader.stats().bytes;
    advance(HEAD_TTL_MS + 1);
    await reader.answer(req("eth_blockNumber"));
    expect(reader.stats()).toMatchObject({ cached: 1, bytes: one });
  });
});

