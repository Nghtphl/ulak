// son_rotus audit: the /api/l1 read proxy (server/l1-read.ts), against a fake node with injected
// time. No network: global fetch throws. A failing test here is a recorded finding
// (docs/audit/inv-api.md).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HEAD_TTL_MS, MAX_BATCH, STALE_MS, createL1Reader, handleL1Read } from "./l1-read";

type Call = { method: string; params: unknown[] };
type Reply = { result: unknown } | { error: { code: number; message: string } } | { status: number; body?: string };

/** A fake node. `reply` decides the answer per call; every call is recorded. */
function fakeNode(reply: (c: Call) => Reply | Promise<Reply>) {
  const calls: Call[] = [];
  const fetchFn = (async (_url: string, init: RequestInit) => {
    const c = JSON.parse(init.body as string) as Call;
    calls.push(c);
    const r = await reply(c);
    if ("status" in r) return new Response(r.body ?? "", { status: r.status, headers: { "content-type": "application/json" } });
    return Response.json({ jsonrpc: "2.0", id: 1, ...r });
  }) as typeof fetch;
  return { fetch: fetchFn, calls };
}

function setup(node: ReturnType<typeof fakeNode>) {
  let t = 1_000_000;
  const reader = createL1Reader({ upstream: "https://node.example/rpc", fetch: node.fetch, now: () => t, sleep: async (ms) => void (t += ms) });
  return { reader, advance: (ms: number) => (t += ms), now: () => t };
}

const req = (method: string, params: unknown[] = [], id: number | string = 1) => ({ jsonrpc: "2.0" as const, id, method, params });

beforeEach(() => {
  vi.stubGlobal("fetch", async () => {
    throw new Error("network blocked in audit tests");
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("/api/l1 (son_rotus audit): method allowlist and batch", () => {
  it("L-001 every non-read or unknown method is -32601 and never reaches the node", async () => {
    const node = fakeNode(() => ({ result: "0x1" }));
    const { reader } = setup(node);
    const methods = [
      "eth_sendRawTransaction", "eth_sendTransaction", "eth_sign", "personal_sign", "eth_signTypedData_v4", "eth_accounts",
      "debug_traceTransaction", "debug_traceCall", "admin_peers", "txpool_content", "eth_subscribe", "eth_newFilter",
      "eth_getStorageAt", "ETH_CALL", "eth_call ", "__proto__", "constructor", "hasOwnProperty",
    ];
    const out = (await handleL1Read(methods.map((m, i) => req(m, [], i)), reader)) as { id: number; error?: { code: number } }[];
    expect(out.map((o) => o.error?.code)).toEqual(methods.map(() => -32601));
    expect(out.map((o) => o.id)).toEqual(methods.map((_, i) => i));
    expect(node.calls).toHaveLength(0);
  });

  it("L-002 malformed items: missing jsonrpc, params not an array, null/number items are -32600", async () => {
    const node = fakeNode(() => ({ result: "0x1" }));
    const { reader } = setup(node);
    const out = (await handleL1Read([{ id: 1, method: "eth_chainId" }, { jsonrpc: "2.0", id: 2, method: "eth_chainId", params: {} }, null, 5, "x"], reader)) as { error?: { code: number } }[];
    expect(out.map((o) => o.error?.code)).toEqual([-32600, -32600, -32600, -32600, -32600]);
    expect(node.calls).toHaveLength(0);
  });

  it("L-003 batch of MAX_BATCH (50) is served, 51 and 0 are refused", async () => {
    const node = fakeNode(() => ({ result: "0x1" }));
    const { reader } = setup(node);
    expect(await handleL1Read(Array.from({ length: MAX_BATCH + 1 }, (_, i) => req("eth_chainId", [], i)), reader)).toBeNull();
    expect(await handleL1Read([], reader)).toBeNull();
    const ok = (await handleL1Read(Array.from({ length: MAX_BATCH }, (_, i) => req("eth_chainId", [], i)), reader)) as unknown[];
    expect(ok).toHaveLength(MAX_BATCH);
    expect(node.calls).toHaveLength(1); // joined
  });
});

describe("/api/l1 (son_rotus audit): eth_getLogs and response size", () => {
  it("L-010 eth_getLogs over the whole chain with no address is refused before the node", async () => {
    const node = fakeNode(() => ({ result: [] }));
    const { reader } = setup(node);
    const a = await handleL1Read(req("eth_getLogs", [{ fromBlock: "0x0", toBlock: "latest" }]), reader);
    const b = await handleL1Read(req("eth_getLogs", [{ address: "0x" + "11".repeat(20), fromBlock: "0x0", toBlock: "0xffffffffff" }]), reader);
    // Finding AF-3: no range or filter limit; both go to the node (subnet-evm's
    // api-max-blocks-per-request defaults to 0 = unlimited, config/env.ts).
    // Fixed in son_rotus F-013: an address is required and the block range is capped.
    expect(node.calls).toHaveLength(0);
    expect(a).toMatchObject({ error: { code: -32602 } });
    expect(b).toMatchObject({ error: { code: -32602 } });
  });

  it("L-011 an oversized node answer (6 MB of logs) is not passed through whole", async () => {
    const log = { address: "0x" + "11".repeat(20), topics: ["0x" + "22".repeat(32)], data: "0x" + "33".repeat(256), blockNumber: "0x1", transactionHash: "0x" + "44".repeat(32), logIndex: "0x0" };
    const many = Array.from({ length: 9_000 }, () => log);
    const node = fakeNode(() => ({ result: many }));
    const { reader } = setup(node);
    const a = await reader.answer(req("eth_getLogs", [{ fromBlock: "0x0", toBlock: "latest" }]));
    expect(JSON.stringify(many).length).toBeGreaterThan(4_500_000); // what the node would send: over Vercel's 4.5 MB response limit
    // Fixed in F-013: refused with a JSON-RPC error instead of passed through.
    // Finding AF-3 (size half): the answer is read whole into memory and returned; past Vercel's 4.5 MB response limit this
    // fails at the platform (error not verified) instead of a JSON-RPC error. Not cached (> 512 KB), so every repeat
    // asks the node again.
    expect("error" in a).toBe(true);
  });
});

describe("/api/l1 (son_rotus audit): cache key and poisoning", () => {
  it("L-020 same method+params with different ids: one node call, each reply keeps its own id", async () => {
    const node = fakeNode(() => ({ result: "0x10" }));
    const { reader } = setup(node);
    const out = (await handleL1Read([req("eth_getBalance", ["0xabc", "latest"], 1), req("eth_getBalance", ["0xabc", "latest"], "two")], reader)) as { id: unknown; result: unknown }[];
    const again = (await handleL1Read(req("eth_getBalance", ["0xabc", "latest"], 99), reader)) as { id: unknown };
    expect(out).toEqual([{ jsonrpc: "2.0", id: 1, result: "0x10" }, { jsonrpc: "2.0", id: "two", result: "0x10" }]);
    expect(again.id).toBe(99);
    expect(node.calls).toHaveLength(1);
  });

  it("L-021 different casing / key order are separate keys: answers are never mixed (no poisoning, only a cache bypass)", async () => {
    const node = fakeNode((c) => ({ result: JSON.stringify(c.params) }));
    const { reader } = setup(node);
    const p1 = [{ to: "0xAbC", data: "0x01" }, "latest"];
    const p2 = [{ to: "0xabc", data: "0x01" }, "latest"];
    const p3 = [{ data: "0x01", to: "0xabc" }, "latest"];
    const [a, b, c] = await Promise.all([p1, p2, p3].map((p) => reader.answer(req("eth_call", p))));
    expect([a, b, c]).toEqual([p1, p2, p3].map((p) => ({ result: JSON.stringify(p) })));
    expect(node.calls).toHaveLength(3);
  });

  it("L-022 a 'latest' answer is cached HEAD_TTL (10 s) at most", async () => {
    let n = 0;
    const node = fakeNode(() => ({ result: `0x${++n}` }));
    const { reader, advance } = setup(node);
    const r = req("eth_call", [{ to: "0x2", data: "0x" }, "latest"]);
    expect(await reader.answer(r)).toEqual({ result: "0x1" });
    advance(HEAD_TTL_MS - 1);
    expect(await reader.answer(r)).toEqual({ result: "0x1" });
    advance(1);
    expect(await reader.answer(r)).toEqual({ result: "0x2" });
  });

  it("L-023 a non-revert node error (e.g. -32000 header not found) is not cached", async () => {
    let fail = true;
    const node = fakeNode(() => (fail ? { error: { code: -32000, message: "header not found" } } : { result: "0x5" }));
    const { reader } = setup(node);
    const r = req("eth_getBlockByNumber", ["0x5", false]);
    expect(await reader.answer(r)).toEqual({ error: { code: -32000, message: "header not found" } });
    fail = false;
    expect(await reader.answer(r)).toEqual({ result: "0x5" });
  });

  it("L-024 a reverted SIMULATION (eth_call with from) is not cached: the next try sees the new state", async () => {
    let reverts = true;
    const node = fakeNode(() => (reverts ? { error: { code: 3, message: "execution reverted" } } : { result: "0x" }));
    const { reader } = setup(node);
    const sim = req("eth_call", [{ from: "0x1", to: "0x2", data: "0x" }, "latest"]);
    expect("error" in (await reader.answer(sim))).toBe(true);
    reverts = false; // e.g. the seller was just KYC-verified / allowlisted
    // Finding AF-8: ttl() checks errors before the `from` rule, so the revert is served for 10 s.
    expect(await reader.answer(sim)).toEqual({ result: "0x" });
  });

  it("L-025 the head used for FINAL_TTL comes only from the node, not from client params", async () => {
    const node = fakeNode((c) => (c.method === "eth_blockNumber" ? { result: "0x10" } : { result: [] }));
    const { reader, advance } = setup(node);
    // A client asks for logs up to a far-future block before any head is known: short TTL only.
    await reader.answer(req("eth_getLogs", [{ fromBlock: "0x1", toBlock: "0xffff" }]));
    advance(HEAD_TTL_MS);
    await reader.answer(req("eth_getLogs", [{ fromBlock: "0x1", toBlock: "0xffff" }]));
    expect(node.calls.filter((c) => c.method === "eth_getLogs")).toHaveLength(2);
    expect(reader.stats().head).toBe(-1n);
  });
});

describe("/api/l1 (son_rotus audit): stale answers and node errors", () => {
  it.skip("OPEN L-030 a stale answer is marked so the browser can tell it from a fresh one", async () => {
    let refuse = false;
    const node = fakeNode(() => (refuse ? { status: 429 } : { result: "0x10" }));
    const { reader, advance } = setup(node);
    const r = req("eth_getBalance", ["0xabc", "latest"]);
    const fresh = await reader.answer(r);
    refuse = true;
    advance(HEAD_TTL_MS + 1);
    const stale = await reader.answer(r);
    // Finding AF-10: up to STALE_MS (10 min) old and byte-identical to a fresh answer; the route
    // adds no header either, so the UI cannot show "may be out of date".
    expect(JSON.stringify(stale)).not.toBe(JSON.stringify(fresh));
    expect(STALE_MS).toBe(600_000);
  });

  it("L-031 upstream failures never echo the upstream URL", async () => {
    const node = fakeNode(() => ({ status: 502, body: "bad gateway https://node.example/rpc" }));
    const { reader } = setup(node);
    const a = await reader.answer(req("eth_chainId"));
    expect(JSON.stringify(a)).not.toMatch(/node\.example/);
    expect(a).toEqual({ error: { code: -32005, message: expect.stringContaining("busy") } });
  });

  it("L-032 an HTTP 400 with a JSON-RPC error body is answered once, not retried 5x and turned into 'busy'", async () => {
    const node = fakeNode(() => ({ status: 400, body: JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32602, message: "invalid argument 0" } }) }));
    const { reader } = setup(node);
    const a = await reader.answer(req("eth_getBalance", ["not-an-address", "latest"]));
    // Finding AF-11 (minor): non-OK statuses are all retried like a 5xx; the node's real error is lost.
    expect(node.calls).toHaveLength(1);
    expect(a).toEqual({ error: { code: -32602, message: "invalid argument 0" } });
  });
});

describe("/api/l1 (son_rotus audit): one client vs the shared upstream budget", () => {
  it.skip("OPEN L-040 one client's 50-item batch does not starve another client's single read", async () => {
    const node = fakeNode((c) => ({ result: c.method === "eth_chainId" ? "0x588cb" : "0x0" }));
    const { reader } = setup(node);
    // Client A: one HTTP request, 50 distinct uncached reads (counts as 1 against the 600/min limit).
    const a = handleL1Read(Array.from({ length: 50 }, (_, i) => req("eth_getBalance", [`0x${i.toString(16)}`, "latest"], i)), reader);
    // Client B arrives right after with one read.
    const b = handleL1Read(req("eth_chainId", [], "b"), reader);
    await Promise.all([a, b]);
    const position = node.calls.findIndex((c) => c.method === "eth_chainId");
    // At 4 calls/s after a burst of 10, position p means B waited about (p - 10) / 4 seconds.
    // Finding AF-4: B is queued behind all of A's items (position 50, ~10 s); A can repeat this
    // 600 times a minute per IP per instance.
    expect(position).toBeLessThan(10);
  });
});
