// son_rotus audit: the route handlers themselves (app/api/pay/route.ts, app/api/l1/route.ts) and
// the security headers in next.config.ts. Route modules are imported fresh per test (their rate
// limiters live in module state). The platform key is never read: @/server/platform is mocked.
// No network: global fetch is a fake node or throws. Failing tests are recorded findings.
import { existsSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keccak256, toBytes, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { FUJI_USDC, L1_BLOCKCHAIN_ID } from "@/config/contracts";
import { buildAuthorization, nonceFor, payeeOf, typedData, usdcDomain, type PayTarget } from "@/lib/pay";
import type { PayDeps } from "./pay";

const SELLER: Address = "0x6666666666666666666666666666666666666666";
const ICTT: PayTarget = {
  mode: "ictt",
  l1BlockchainId: L1_BLOCKCHAIN_ID,
  invoiceBook: "0x3333333333333333333333333333333333333333",
  payRouter: "0x5555555555555555555555555555555555555555",
  nativeTokenRemote: "0x2222222222222222222222222222222222222222",
};
const NOW = BigInt(Math.floor(Date.now() / 1000));
const buyer = privateKeyToAccount(keccak256(toBytes("ulak.audit.route.buyer")));

const state = vi.hoisted(() => ({ status: undefined as unknown }));
vi.mock("@/server/platform", () => ({ platform: () => state.status }));

function fakeDeps(over: Partial<PayDeps> = {}): PayDeps {
  return {
    config: { target: ICTT, kycGate: "0x1111111111111111111111111111111111111111", usdc: FUJI_USDC },
    nowSeconds: () => NOW,
    account: "0x06C0647365b8F2Ada40BbF8ca8eE9E66bfDFcad0",
    fuji: { readContract: (async () => false) as never, simulateContract: (async () => ({ request: {} })) as never },
    l1: {
      readContract: (async ({ functionName }: { functionName: string }) =>
        functionName === "getInvoice" ? { seller: SELLER, status: 1, createdAt: 1n, amountUsdc6: 10_000_000n, paidUsdc6: 0n, ref: "0x" + "00".repeat(32) } : true) as never,
    },
    send: async () => ("0x" + "ab".repeat(32)) as Hex,
    ...over,
  };
}

async function signedBody() {
  const value = 5_000_000n;
  const salt = ("0x" + "01".repeat(32)) as Hex;
  const nonce = nonceFor(ICTT, { invoiceId: 42n, seller: SELLER, amountUsdc6: value, salt });
  const auth = buildAuthorization({ buyer: buyer.address, payee: payeeOf(ICTT), amountUsdc6: value, nonce, nowSeconds: NOW });
  const signature = await buyer.signTypedData(typedData(usdcDomain("USD Coin", "2", FUJI_USDC), auth));
  return { invoiceId: "42", seller: SELLER, salt, from: buyer.address, value: value.toString(), validAfter: "0", validBefore: auth.validBefore.toString(), nonce, signature };
}

let ipCounter = 0;
const freshIp = () => `198.51.100.${++ipCounter % 250}`;
function post(url: string, body: BodyInit, headers: Record<string, string> = {}) {
  return new Request(url, { method: "POST", body, headers: { "content-type": "application/json", "x-forwarded-for": freshIp(), ...headers } });
}

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("fetch", async () => {
    throw new Error("network blocked in audit tests");
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("audit route /api/pay", () => {
  const load = async () => (await import("@/app/api/pay/route")) as Record<string, unknown> & { POST: (r: Request) => Promise<Response> };
  const URL_ = "http://localhost/api/pay";

  it("R-P01 only POST is exported (Next answers other methods with 405)", async () => {
    state.status = { ok: true, deps: fakeDeps() };
    const mod = await load();
    for (const m of ["GET", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]) expect(mod[m], m).toBeUndefined();
  });

  it("R-P02 malformed and empty JSON are 400 invalid_request", async () => {
    state.status = { ok: true, deps: fakeDeps() };
    const { POST } = await load();
    for (const b of ["{", "", "nul", "{\"a\":1,}"]) {
      const r = await POST(post(URL_, b));
      expect(r.status).toBe(400);
      expect(await r.json()).toEqual({ error: "The body must be JSON.", code: "invalid_request" });
    }
  });

  it("R-P03 not configured is 503 with a generic reason", async () => {
    state.status = { ok: false, reason: "Payments are not configured on this server." };
    const { POST } = await load();
    const r = await POST(post(URL_, "{}"));
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: "Payments are not configured on this server.", code: "not_configured" });
  });

  it("R-P04 a valid body returns 200 with the hash and cache-control: no-store", async () => {
    state.status = { ok: true, deps: fakeDeps() };
    const { POST } = await load();
    const r = await POST(post(URL_, JSON.stringify(await signedBody())));
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.json()).toEqual({ txHash: "0x" + "ab".repeat(32) });
  });

  it("R-P05 content-type is not checked: text/plain JSON is processed (INFO: no CSRF impact, the signature is the authority)", async () => {
    state.status = { ok: true, deps: fakeDeps() };
    const { POST } = await load();
    const r = await POST(post(URL_, JSON.stringify(await signedBody()), { "content-type": "text/plain" }));
    expect(r.status).toBe(200);
  });

  it("R-P06 a 1 MB body is refused as too large (413) before parsing", async () => {
    state.status = { ok: true, deps: fakeDeps() };
    const { POST } = await load();
    const r = await POST(post(URL_, JSON.stringify({ ...(await signedBody()), pad: "x".repeat(1_000_000) })));
    // Finding AF-12 (minor): no size check; the body is parsed whole and refused by the schema (400).
    expect(r.status).toBe(413);
  });

  it("R-P07 an unexpected throw is a generic 500 without stack or message", async () => {
    state.status = { ok: true, deps: fakeDeps({ nowSeconds: () => { throw new Error("boom at /var/task/secret.ts:1"); } }) };
    const { POST } = await load();
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await POST(post(URL_, JSON.stringify(await signedBody())));
    expect(r.status).toBe(500);
    const text = await r.text();
    expect(text).toBe(JSON.stringify({ error: "Unexpected server error.", code: "internal" }));
    expect(errSpy.mock.calls.flat().join(" ")).not.toMatch(/boom|secret/);
    errSpy.mockRestore();
  });

  it("R-P08 rate limit: the 11th request from one IP in a minute is 429; another IP is unaffected", async () => {
    state.status = { ok: true, deps: fakeDeps() };
    const { POST } = await load();
    const ip = { "x-forwarded-for": "203.0.113.9" };
    const codes: number[] = [];
    for (let i = 0; i < 11; i++) codes.push((await POST(post(URL_, "{", ip))).status);
    expect(codes.slice(0, 10).every((c) => c === 400)).toBe(true);
    expect(codes[10]).toBe(429);
    expect((await POST(post(URL_, "{", { "x-forwarded-for": "203.0.113.10" }))).status).toBe(400);
  });

  it("R-P09 a client-supplied first x-forwarded-for entry picks the bucket (spoofable where the edge does not overwrite it)", async () => {
    state.status = { ok: true, deps: fakeDeps() };
    const { POST } = await load();
    const codes: number[] = [];
    for (let i = 0; i < 30; i++) codes.push((await POST(post(URL_, "{", { "x-forwarded-for": `10.0.0.${i}, 203.0.113.9` }))).status);
    // Recorded (AF-9): 30 requests from the same real address, none limited. On Vercel the edge
    // overwrites x-forwarded-for (docs), so this needs a non-Vercel deploy or a proxy in front.
    expect(codes.every((c) => c === 400)).toBe(true);
  });
});

describe("audit route /api/l1", () => {
  const URL_ = "http://localhost/api/l1";
  async function load(reply: (method: string) => unknown = () => "0x588cb") {
    vi.stubEnv("L1_RPC_URL", "https://fake-l1.example/rpc");
    const upstream: string[] = [];
    vi.stubGlobal("fetch", async (u: string, init: RequestInit) => {
      if (u !== "https://fake-l1.example/rpc") throw new Error(`network blocked: ${u}`);
      const { method } = JSON.parse(init.body as string) as { method: string };
      upstream.push(method);
      return Response.json({ jsonrpc: "2.0", id: 1, result: reply(method) });
    });
    const mod = (await import("@/app/api/l1/route")) as Record<string, unknown> & { POST: (r: Request) => Promise<Response> };
    return Object.assign(mod, { upstream }) as Record<string, unknown> & { POST: (r: Request) => Promise<Response>; upstream: string[] };
  }

  it("R-L01 only POST is exported; no CORS header on answers (same-origin use only)", async () => {
    const mod = await load();
    for (const m of ["GET", "PUT", "PATCH", "DELETE", "OPTIONS"]) expect(mod[m], m).toBeUndefined();
    const r = await mod.POST(post(URL_, JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId" }), { origin: "https://evil.example" }));
    expect(r.status).toBe(200);
    expect(r.headers.get("access-control-allow-origin")).toBeNull();
    expect(r.headers.get("cache-control")).toBe("no-store");
  });

  it("R-L02 parse error 400 / -32700; batch of 51 is 400 / -32600; ASCII body over 256 KiB is 413", async () => {
    const { POST, upstream } = await load();
    const a = await POST(post(URL_, "{"));
    expect([a.status, ((await a.json()) as { error: { code: number } }).error.code]).toEqual([400, -32700]);
    const b = await POST(post(URL_, JSON.stringify(Array.from({ length: 51 }, (_, i) => ({ jsonrpc: "2.0", id: i, method: "eth_chainId" })))));
    expect([b.status, ((await b.json()) as { error: { code: number } }).error.code]).toEqual([400, -32600]);
    const c = await POST(post(URL_, JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: ["x".repeat(300_000)] })));
    expect(c.status).toBe(413);
    expect(upstream).toHaveLength(0);
  });

  it("R-L03 the body limit counts bytes: ~300 KB of 3-byte characters is 413", async () => {
    const { POST } = await load();
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "x" + "€".repeat(100_000) });
    expect(Buffer.byteLength(body)).toBeGreaterThan(256 * 1024);
    const r = await POST(post(URL_, body));
    // Finding AF-12 (minor): text.length counts UTF-16 units, so this passes the 256 KiB check, and
    // the 300 KB method name is echoed back in the -32601 message.
    expect(r.status).toBe(413);
  });

  it("R-L04 the per-IP limit counts batch items, not HTTP requests", async () => {
    const { POST } = await load();
    const ip = { "x-forwarded-for": "203.0.113.50" };
    const batch = JSON.stringify(Array.from({ length: 50 }, (_, i) => ({ jsonrpc: "2.0", id: i, method: "eth_chainId" })));
    const codes: number[] = [];
    for (let i = 0; i < 13; i++) codes.push((await POST(post(URL_, batch, ip))).status);
    // Finding AF-4: 650 items from one IP in a minute, all 200 (limit is 600 requests/min, each up to 50 items).
    expect(codes).toContain(429);
  });

  it("R-L05 the 601st request from one IP in a minute is 429 with a JSON-RPC body", async () => {
    const { POST } = await load();
    const ip = { "x-forwarded-for": "203.0.113.51" };
    let last: Response | undefined;
    for (let i = 0; i < 601; i++) last = await POST(post(URL_, "{", ip));
    expect(last!.status).toBe(429);
    expect(await last!.json()).toEqual({ jsonrpc: "2.0", id: null, error: { code: -32005, message: expect.stringContaining("Too many requests") } });
  });

  it("R-L06 not configured is 503", async () => {
    vi.stubEnv("L1_RPC_URL", "");
    vi.stubEnv("NEXT_PUBLIC_L1_RPC_URL", "");
    const { POST } = (await import("@/app/api/l1/route")) as { POST: (r: Request) => Promise<Response> };
    expect((await POST(post(URL_, "{}"))).status).toBe(503);
  });
});

describe("audit security headers (next.config.ts, proxy, vercel.json)", () => {
  const root = path.resolve(import.meta.dirname, "../..");

  it("H-01 signing pages (/pay/[id], /seller) send frame-ancestors / X-Frame-Options, Referrer-Policy and Permissions-Policy", async () => {
    const cfg = (await import("../../next.config")).default as { headers?: () => Promise<{ source: string; headers: { key: string; value: string }[] }[]> };
    const hasProxy = ["src/proxy.ts", "src/middleware.ts", "proxy.ts", "middleware.ts", "vercel.json", "../vercel.json"].some((f) => existsSync(path.join(root, f)));
    expect(hasProxy).toBe(false); // recorded: nothing else sets headers either
    // Finding AF-13: no headers() at all, so any site can frame the pay page (clickjacking on the
    // wallet's "sign" step) and no Referrer-Policy / Permissions-Policy is sent.
    expect(typeof cfg.headers).toBe("function");
    const rules = (await cfg.headers!()).flatMap((r) => r.headers.map((h) => `${r.source} ${h.key.toLowerCase()}: ${h.value}`)).join("\n");
    expect(rules).toMatch(/frame-ancestors 'none'|x-frame-options: DENY/i);
    expect(rules).toMatch(/referrer-policy/i);
    expect(rules).toMatch(/permissions-policy/i);
  });
});
