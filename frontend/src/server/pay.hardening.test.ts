// son_rotus audit: /api/pay logic (server/pay.ts, send.ts, mutex.ts, rate-limit.ts).
// Everything runs on fake clients or viem clients whose fetch is stubbed; any real network call
// throws "network blocked". A failing test here is a recorded finding (docs/audit/inv-api.md).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createPublicClient,
  createWalletClient,
  custom,
  encodeErrorResult,
  ContractFunctionExecutionError,
  ContractFunctionRevertedError,
  hexToBigInt,
  http,
  keccak256,
  numberToHex,
  TimeoutError,
  toBytes,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { payRouterAbi } from "@/abi/payRouter";
import { fuji, ulakL1 } from "@/config/chains";
import { FUJI_USDC, L1_BLOCKCHAIN_ID } from "@/config/contracts";
import { buildAuthorization, nonceFor, payeeOf, typedData, usdcDomain, type PayTarget } from "@/lib/pay";
import { handlePay, type PayConfig, type PayDeps } from "./pay";
import { PAY_HTTP_OPTIONS } from "./rpc-options";
import { createPlatformSender } from "./send";
import { clientIp, createRateLimiter } from "./rate-limit";

const ICTT: PayTarget = {
  mode: "ictt",
  l1BlockchainId: L1_BLOCKCHAIN_ID,
  invoiceBook: "0x3333333333333333333333333333333333333333",
  payRouter: "0x5555555555555555555555555555555555555555",
  nativeTokenRemote: "0x2222222222222222222222222222222222222222",
};
const ONEWAY: PayTarget = {
  mode: "oneway",
  l1BlockchainId: L1_BLOCKCHAIN_ID,
  invoiceBook: "0x3333333333333333333333333333333333333333",
  gateway: "0x8888888888888888888888888888888888888888",
  ulakMinter: "0x7777777777777777777777777777777777777777",
};
const base = { kycGate: "0x1111111111111111111111111111111111111111" as Address, usdc: FUJI_USDC };
const config: PayConfig = { ...base, target: ICTT };
const SELLER: Address = "0x6666666666666666666666666666666666666666";
const OTHER_SELLER: Address = "0x9999999999999999999999999999999999999999";
const NOW = 1_800_000_000n;
const buyer = privateKeyToAccount(keccak256(toBytes("ulak.audit.buyer")));
const platformAccount = privateKeyToAccount(keccak256(toBytes("ulak.audit.platform")));
const SALT: Hex = "0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const SECP256K1_N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;

type Body = Record<string, string>;

async function signedBody(over: { value?: bigint; invoiceId?: bigint; seller?: Address; salt?: Hex; target?: PayTarget; chainId?: number } = {}): Promise<Body> {
  const value = over.value ?? 5_000_000n;
  const invoiceId = over.invoiceId ?? 42n;
  const seller = over.seller ?? SELLER;
  const salt = over.salt ?? SALT;
  const target = over.target ?? ICTT;
  const nonce = nonceFor(target, { invoiceId, seller, amountUsdc6: value, salt });
  const auth = buildAuthorization({ buyer: buyer.address, payee: payeeOf(target), amountUsdc6: value, nonce, nowSeconds: NOW });
  const domain = { ...usdcDomain("USD Coin", "2", FUJI_USDC), ...(over.chainId ? { chainId: over.chainId } : {}) };
  const signature = await buyer.signTypedData(typedData(domain, auth));
  return {
    invoiceId: invoiceId.toString(), seller, salt, from: buyer.address, value: value.toString(),
    validAfter: "0", validBefore: auth.validBefore.toString(), nonce, signature,
  };
}

type L1State = { status: number; seller: Address; amount: bigint; paid: bigint; buyerKyc: boolean; sellerKyc: boolean };

function deps(o: { l1?: Partial<L1State>; used?: boolean | (() => Promise<boolean>); simulate?: () => Promise<unknown>; send?: PayDeps["send"]; config?: PayConfig } = {}) {
  const l1s: L1State = { status: 1, seller: SELLER, amount: 10_000_000n, paid: 0n, buyerKyc: true, sellerKyc: true, ...o.l1 };
  const simulate = vi.fn(o.simulate ?? (async () => ({ request: { simulated: true } })));
  const send = vi.fn(o.send ?? (async () => ("0x" + "ab".repeat(32)) as Hex));
  const l1Read = vi.fn(async ({ functionName, args }: { functionName: string; args: unknown[] }) => {
    if (functionName === "getInvoice") return { seller: l1s.seller, status: l1s.status, createdAt: 1n, amountUsdc6: l1s.amount, paidUsdc6: l1s.paid, ref: "0x" + "00".repeat(32) };
    if (functionName === "isVerified") return args[0] === SELLER ? l1s.sellerKyc : l1s.buyerKyc;
    throw new Error(functionName);
  });
  const fujiRead = vi.fn(async () => (typeof o.used === "function" ? o.used() : (o.used ?? false)));
  const d: PayDeps = {
    config: o.config ?? config,
    nowSeconds: () => NOW,
    account: platformAccount.address,
    fuji: { readContract: fujiRead as never, simulateContract: simulate as never },
    l1: { readContract: l1Read as never },
    send,
  };
  return { d, simulate, send, l1Read, fujiRead };
}

const code = (r: Awaited<ReturnType<typeof handlePay>>) => ("code" in r.body ? r.body.code : "ok");
const msg = (r: Awaited<ReturnType<typeof handlePay>>) => ("error" in r.body ? r.body.error : "");

function revertError(reason: string) {
  const data = encodeErrorResult({ abi: [{ type: "error", name: "Error", inputs: [{ type: "string", name: "m" }] }], errorName: "Error", args: [reason] });
  return new ContractFunctionExecutionError(new ContractFunctionRevertedError({ abi: payRouterAbi, data, functionName: "pay" }), { abi: payRouterAbi, functionName: "pay", args: [] });
}

beforeEach(() => {
  vi.stubGlobal("fetch", async () => {
    throw new Error("network blocked in audit tests");
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("audit /api/pay: input validation", () => {
  it("P-010 wrong-type and missing fields are invalid_request (numbers, arrays, strings, missing signature)", async () => {
    const body = await signedBody();
    const { d, l1Read } = deps();
    for (const bad of [
      { ...body, value: 5_000_000 },
      { ...body, invoiceId: 42 },
      { ...body, validBefore: Number(body.validBefore) },
      Object.fromEntries(Object.entries(body).filter(([k]) => k !== "signature")),
      [body],
      "not an object",
      42,
      {},
    ]) {
      const r = await handlePay(bad, d);
      expect([r.status, code(r)]).toEqual([400, "invalid_request"]);
    }
    expect(l1Read).not.toHaveBeenCalled();
  });

  it("P-011 amount strings: decimals, spaces, exponent, hex, sign and empty are refused; leading zeros are the same amount", async () => {
    const body = await signedBody();
    const { d } = deps();
    for (const v of ["1.5", "5000000.0", " 5000000", "5000000 ", "1e6", "0x4c4b40", "+5000000", "-5000000", "", "５０００"]) {
      expect(code(await handlePay({ ...body, value: v }, d)), v).toBe("invalid_request");
    }
    // Leading zeros parse to the same bigint, so the recomputed nonce still matches.
    expect(code(await handlePay({ ...body, value: "0005000000" }, d))).toBe("ok");
  });

  it("P-012 huge amounts: > uint256 is invalid_request, a uint256-sized value is above_maximum", async () => {
    const body = await signedBody();
    const { d } = deps();
    expect(code(await handlePay({ ...body, value: "9".repeat(78) }, d))).toBe("invalid_request");
    expect(code(await handlePay({ ...body, value: "9".repeat(79) }, d))).toBe("invalid_request");
    expect(code(await handlePay({ ...body, value: ((1n << 256n) - 1n).toString() }, d))).toBe("above_maximum");
    expect(code(await handlePay({ ...body, value: "0" }, d))).toBe("below_minimum");
  });

  it("P-013 hex fields: bad chars, short/odd/oversized signature refused; uppercase nonce/salt accepted", async () => {
    const body = await signedBody();
    const d = () => deps().d; // fresh instance per call: since F-003 the same signature is refused while in flight
    expect(code(await handlePay({ ...body, nonce: "0x" + "zz".repeat(32) }, d()))).toBe("invalid_request");
    expect(code(await handlePay({ ...body, salt: "0X" + body.salt.slice(2) }, d()))).toBe("invalid_request");
    expect(code(await handlePay({ ...body, from: "0x1234" }, d()))).toBe("invalid_request");
    expect(code(await handlePay({ ...body, signature: body.signature.slice(0, -1) }, d()))).toBe("invalid_request");
    expect(code(await handlePay({ ...body, signature: body.signature.slice(0, -4) }, d()))).toBe("invalid_request"); // 63 bytes
    expect(code(await handlePay({ ...body, signature: body.signature.slice(0, -2) }, d()))).toBe("ok"); // 64 bytes: EIP-2098 compact, normalized
    expect(code(await handlePay({ ...body, signature: "0x" + "ab".repeat(2049) }, d()))).toBe("invalid_request");
    expect(code(await handlePay({ ...body, signature: "0x" + "ab".repeat(2048) }, d()))).toBe("ok"); // ERC-1271 sized, left to simulation
    expect(code(await handlePay({ ...body, nonce: "0x" + body.nonce.slice(2).toUpperCase(), salt: "0x" + body.salt.slice(2).toUpperCase() }, d()))).toBe("ok");
  });

  it("P-014 a seller address in any case is normalised (checksum not enforced, no throw)", async () => {
    const body = await signedBody();
    const d = () => deps().d; // fresh instance per call: since F-003 the same signature is refused while in flight
    expect(code(await handlePay({ ...body, seller: body.seller.toLowerCase() }, d()))).toBe("ok");
    expect(code(await handlePay({ ...body, from: "0x" + body.from.slice(2).toUpperCase() }, d()))).toBe("ok");
  });
});

describe("audit /api/pay: time window", () => {
  it("P-020 validAfter == now and in the future are not_yet_valid; now-1 passes", async () => {
    const body = await signedBody();
    const d = () => deps().d; // fresh instance per call: since F-003 the same signature is refused while in flight
    expect(code(await handlePay({ ...body, validAfter: NOW.toString() }, d()))).toBe("not_yet_valid");
    expect(code(await handlePay({ ...body, validAfter: (NOW + 100n).toString() }, d()))).toBe("not_yet_valid");
    expect(code(await handlePay({ ...body, validAfter: (NOW - 1n).toString() }, d()))).toBe("ok");
  });

  it("P-021 validBefore boundary: now+30 expired, now+31 accepted, far future accepted", async () => {
    const body = await signedBody();
    const d = () => deps().d; // fresh instance per call: since F-003 the same signature is refused while in flight
    expect(code(await handlePay({ ...body, validBefore: (NOW + 30n).toString() }, d()))).toBe("expired");
    expect(code(await handlePay({ ...body, validBefore: (NOW + 31n).toString() }, d()))).toBe("ok");
    expect(code(await handlePay({ ...body, validBefore: ((1n << 256n) - 1n).toString() }, d()))).toBe("ok");
  });
});

describe("audit /api/pay: nonce binding", () => {
  it("P-030 a nonce made for another invoice, seller, salt, amount, gateway or L1 is nonce_mismatch before any chain read", async () => {
    const { d, l1Read, fujiRead } = deps();
    const good = await signedBody();
    const forOtherInvoice = await signedBody({ invoiceId: 43n });
    expect(code(await handlePay({ ...forOtherInvoice, invoiceId: "42" }, d))).toBe("nonce_mismatch");
    const forOtherSeller = await signedBody({ seller: OTHER_SELLER });
    expect(code(await handlePay({ ...forOtherSeller, seller: SELLER }, d))).toBe("nonce_mismatch");
    expect(code(await handlePay({ ...good, salt: "0x" + "11".repeat(32) }, d))).toBe("nonce_mismatch");
    const otherRouter = await signedBody({ target: { ...ICTT, payRouter: "0x5555555555555555555555555555555555555556" } as PayTarget });
    expect(code(await handlePay(otherRouter, d))).toBe("nonce_mismatch");
    const otherGateway = await signedBody({ target: { ...ONEWAY, gateway: "0x8888888888888888888888888888888888888889" } as PayTarget });
    expect(code(await handlePay(otherGateway, deps({ config: { ...base, target: ONEWAY } }).d))).toBe("nonce_mismatch");
    const otherL1 = await signedBody({ target: { ...ICTT, l1BlockchainId: ("0x" + "77".repeat(32)) as Hex } });
    expect(code(await handlePay(otherL1, d))).toBe("nonce_mismatch");
    expect(l1Read).not.toHaveBeenCalled();
    expect(fujiRead).not.toHaveBeenCalled();
  });
});

describe("audit /api/pay: invoice state", () => {
  it("P-040 cancelled (4), paid (3), none (0) and unknown status values are invoice_not_payable", async () => {
    const body = await signedBody();
    for (const status of [0, 3, 4, 5, 255]) {
      expect(code(await handlePay(body, deps({ l1: { status } }).d)), String(status)).toBe("invoice_not_payable");
    }
    expect(code(await handlePay(body, deps({ l1: { status: 2, paid: 1_000_000n } }).d))).toBe("ok");
  });

  it("P-041 the exact open balance passes, one unit more is overpayment", async () => {
    const body = await signedBody({ value: 5_000_000n });
    expect(code(await handlePay(body, deps({ l1: { paid: 5_000_000n } }).d))).toBe("ok");
    expect(code(await handlePay(body, deps({ l1: { paid: 5_000_001n } }).d))).toBe("overpayment");
  });
});

describe("audit /api/pay: signature checks are left to the simulation", () => {
  it("P-050 high-s signature: forwarded unchanged to simulation, its revert becomes a 422 (no local check)", async () => {
    const body = await signedBody();
    const r = hexToBigInt(("0x" + body.signature.slice(2, 66)) as Hex);
    const s = hexToBigInt(("0x" + body.signature.slice(66, 130)) as Hex);
    const v = parseInt(body.signature.slice(130, 132), 16);
    const highS = (numberToHex(r, { size: 32 }) + numberToHex(SECP256K1_N - s, { size: 32 }).slice(2) + (v === 27 ? "1c" : "1b")) as Hex;
    const { d, simulate, send } = deps({ simulate: async () => { throw revertError("ECRecover: invalid signature 's' value"); } });
    const out = await handlePay({ ...body, signature: highS }, d);
    expect([out.status, code(out)]).toEqual([422, "would_revert"]);
    expect((simulate.mock.calls[0] as unknown as [{ args: unknown[] }])[0].args[8]).toBe(highS);
    expect(send).not.toHaveBeenCalled();
    // Recorded: the reason is not in lib/errors REVERTS, so the buyer sees the raw reason.
    expect(msg(out)).toBe("The transaction would revert: ECRecover: invalid signature 's' value");
  });

  it("P-051 wrong EIP-712 domain (chainId 1): simulation revert -> 422 with a readable message", async () => {
    const body = await signedBody({ chainId: 1 });
    const { d, send } = deps({ simulate: async () => { throw revertError("FiatTokenV2: invalid signature"); } });
    const out = await handlePay(body, d);
    expect(out).toEqual({ status: 422, body: { code: "would_revert", error: "The signature is not valid for this payment." } });
    expect(send).not.toHaveBeenCalled();
  });

  it.skip("ACCEPTED (simulation catches it, no extra read worth adding) P-052 a 65-byte signature that does not recover to `from` costs no L1 read (cheap local pre-check)", async () => {
    const body = await signedBody();
    const { d, l1Read } = deps({ simulate: async () => { throw revertError("FiatTokenV2: invalid signature"); } });
    const out = await handlePay({ ...body, signature: "0x" + "11".repeat(64) + "1b" }, d);
    expect(code(out)).toBe("would_revert");
    // Finding AF-6: today the server does 3 L1 reads + 1 Fuji read + 1 simulation for any
    // well-formed garbage signature (the nonce is computable from public data).
    expect(l1Read).toHaveBeenCalledTimes(0);
  });
});

describe("audit /api/pay: replay and concurrency", () => {
  it("P-060 replay after the authorization is used is refused before simulation", async () => {
    const body = await signedBody();
    const { d, simulate } = deps({ used: true });
    expect(code(await handlePay(body, d))).toBe("authorization_used");
    expect(simulate).not.toHaveBeenCalled();
  });

  it("P-061 two concurrent requests with the SAME signed body broadcast only one transaction", async () => {
    const body = await signedBody();
    // authorizationState stays false until the first tx is mined (it is only pending).
    const { d, send } = deps({ send: async () => { await new Promise((r) => setTimeout(r, 20)); return ("0x" + "ab".repeat(32)) as Hex; } });
    const [a, b] = await Promise.all([handlePay(body, d), handlePay(body, d)]);
    expect([a.status, b.status]).toContain(200);
    // Finding AF-1: nothing de-duplicates on (from, nonce); both pass the checks and the platform
    // broadcasts twice. The second tx reverts on chain and the platform pays its gas.
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("P-062 the platform sender runs writeContract one at a time for different requests (send lock)", async () => {
    let active = 0;
    let maxActive = 0;
    const order: number[] = [];
    let n = 0;
    const wallet = {
      chain: fuji,
      writeContract: vi.fn(async () => {
        const me = ++n;
        active++;
        maxActive = Math.max(maxActive, active);
        await new Promise((r) => setTimeout(r, 10));
        order.push(me);
        active--;
        if (me === 2) throw new Error("nonce too low");
        return ("0x" + me.toString(16).padStart(64, "0")) as Hex;
      }),
    };
    const send = createPlatformSender(wallet as never, platformAccount);
    const results = await Promise.allSettled([send({ a: 1 }), send({ a: 2 }), send({ a: 3 })]);
    expect(maxActive).toBe(1);
    expect(order).toEqual([1, 2, 3]);
    expect(results.map((r) => r.status)).toEqual(["fulfilled", "rejected", "fulfilled"]);
    // each call uses the local account, never the json-rpc account of the simulation
    for (const c of wallet.writeContract.mock.calls as unknown as [{ account: unknown }][]) expect(c[0].account).toBe(platformAccount);
  });

  it("P-063 cross-instance nonce clash ('nonce too low') is a retryable 502 send_failed", async () => {
    const body = await signedBody();
    const out = await handlePay(body, deps({ send: async () => { throw new Error("nonce too low"); } }).d);
    expect([out.status, code(out)]).toEqual([502, "send_failed"]);
  });

  it("P-064 a send that times out (tx may already be broadcast) does not tell the buyer the signature was unused", async () => {
    const body = await signedBody();
    const out = await handlePay(body, deps({ send: async () => { throw new TimeoutError({ body: {}, url: "https://fuji.example/rpc" }); } }).d);
    expect(out.status).toBe(502);
    // Finding AF-2: the reply says "Your signature was not used; you can retry." The UI then makes
    // the buyer sign a NEW authorization (new salt), so if the first tx did land, they pay twice.
    expect(msg(out)).not.toMatch(/was not used/);
  });
});

describe("audit /api/pay: low platform balance (real viem wallet, in-memory transport)", () => {
  it("P-070 insufficient platform AVAX: send fails without leaking, and the buyer is not told to retry", async () => {
    const transport = custom({
      async request({ method }: { method: string }) {
        switch (method) {
          case "eth_chainId": return "0xa869";
          case "eth_getTransactionCount": return "0x5";
          case "eth_maxPriorityFeePerGas": return "0x1";
          case "eth_gasPrice": return "0xa0";
          case "eth_getBlockByNumber": return { baseFeePerGas: "0xa", number: "0x1", timestamp: "0x1", hash: "0x" + "00".repeat(32), transactions: [] };
          case "eth_estimateGas":
          case "eth_sendRawTransaction":
            throw Object.assign(new Error(`insufficient funds for gas * price + value: address ${platformAccount.address} have 0 want 9000000`), { code: -32000 });
          default: throw new Error(`unexpected ${method}`);
        }
      },
    });
    const wallet = createWalletClient({ account: platformAccount, chain: fuji, transport });
    const sender = createPlatformSender(wallet, platformAccount);
    const body = await signedBody();
    const request = { address: payeeOf(ICTT), abi: payRouterAbi, functionName: "setGasLimits", args: [310_000n, 162_000n] };
    const out = await handlePay(body, deps({ simulate: async () => ({ request }), send: sender }).d);
    // Fixed in son_rotus F-011: a distinct code, not a retryable send_failed.
    expect([out.status, code(out)]).toEqual([503, "platform_unfunded"]);
    expect(msg(out)).not.toMatch(/Version: viem|Request Arguments|at .*\.ts/);
    // Finding AF-5: no pre-flight balance check / distinct code; the buyer is told to retry.
    expect(msg(out)).not.toMatch(/you can retry/);
  });
});

describe("audit /api/pay: internal information in error replies (real viem http clients, stubbed fetch)", () => {
  const L1_URL = "https://l1-node.internal.example/ext/bc/SECRETKEY_L1/rpc?token=SECRETKEY_L1";
  const FUJI_URL = "https://fuji.internal.example/ext/bc/C/rpc?apikey=SECRETKEY_FUJI";

  function realClientDeps(fetchFn: typeof fetch) {
    vi.stubGlobal("fetch", fetchFn);
    const l1 = createPublicClient({ chain: ulakL1, transport: http(L1_URL, PAY_HTTP_OPTIONS) });
    const fujiPub = createPublicClient({ chain: fuji, transport: http(FUJI_URL, PAY_HTTP_OPTIONS) });
    const d: PayDeps = { config, nowSeconds: () => NOW, account: platformAccount.address, fuji: fujiPub, l1, send: async () => { throw new Error("must not send"); } };
    return d;
  }
  const LEAK = /SECRETKEY|internal\.example|Request body|Version: viem|URL:|\n\s+at /;

  it("P-080 L1 answers HTTP 429: 503 l1_unavailable, no URL/key/stack; counts node hits per request", async () => {
    const urls: string[] = [];
    const d = realClientDeps((async (u: string | URL | Request) => {
      urls.push(String(u));
      return new Response("rate limited", { status: 429 });
    }) as typeof fetch);
    const out = await handlePay(await signedBody(), d);
    expect([out.status, code(out)]).toEqual([503, "l1_unavailable"]);
    expect(msg(out)).not.toMatch(LEAK);
    expect(urls.every((u) => u === L1_URL)).toBe(true);
    // Finding AF-7: viem's default http transport retries a 429 itself, so one /api/pay request
    // hits the rate-limited node several times (no pacing, no cool-down, unlike /api/l1).
    expect(urls.length).toBeLessThanOrEqual(1);
  }, 20_000);

  it("P-081 Fuji network error on authorizationState: 503 fuji_unavailable, no URL/key/stack", async () => {
    const d = realClientDeps((async (u: string | URL | Request, init?: RequestInit) => {
      if (String(u) === FUJI_URL) throw new TypeError(`fetch failed: connect ECONNREFUSED ${FUJI_URL}`);
      const req = JSON.parse(String(init?.body)) as { id: number; params: [{ data: Hex }] };
      // getInvoice(tuple) / isVerified(bool): answer with ABI-encoded data
      const data = req.params[0].data;
      const isInvoice = data.startsWith("0x" + keccak256(toBytes("getInvoice(uint256)")).slice(2, 10));
      const result = isInvoice
        ? "0x" + [SELLER.slice(2).toLowerCase().padStart(64, "0"), "1".padStart(64, "0"), "1".padStart(64, "0"), (10_000_000).toString(16).padStart(64, "0"), "0".padStart(64, "0"), "0".padStart(64, "0")].join("")
        : "0x" + "1".padStart(64, "0");
      return Response.json({ jsonrpc: "2.0", id: req.id, result });
    }) as typeof fetch);
    const out = await handlePay(await signedBody(), d);
    expect([out.status, code(out)]).toEqual([503, "fuji_unavailable"]);
    expect(msg(out)).not.toMatch(LEAK);
  }, 20_000);

  it("P-082 node returns a JSON-RPC error that names an internal URL: not echoed (codes 3, -32000, -32603, -32005)", async () => {
    const echoed: Record<string, string | false> = {};
    for (const rpcCode of [3, -32000, -32603, -32005]) {
      const d = realClientDeps((async (_u: string | URL | Request, init?: RequestInit) => {
        const req = JSON.parse(String(init?.body)) as { id: number };
        return Response.json({ jsonrpc: "2.0", id: req.id, error: { code: rpcCode, message: "upstream https://internal.example/SECRETKEY_L1 failed" } });
      }) as typeof fetch);
      const out = await handlePay(await signedBody(), d);
      expect(code(out)).toBe("l1_unavailable");
      echoed[String(rpcCode)] = LEAK.test(msg(out)) ? msg(out) : false;
    }
    expect(echoed).toEqual({ "3": false, "-32000": false, "-32603": false, "-32005": false });
  }, 30_000);
});

describe("audit rate limiter and client IP", () => {
  it("P-090 the limiter key is the FIRST x-forwarded-for entry (client-controlled unless the edge overwrites it)", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "6.6.6.6, 203.0.113.7" }))).toBe("6.6.6.6");
    expect(clientIp(new Headers({ "x-real-ip": "203.0.113.7" }))).toBe("203.0.113.7");
    expect(clientIp(new Headers({ "x-forwarded-for": "1.1.1.1", "x-real-ip": "203.0.113.7" }))).toBe("1.1.1.1");
    expect(clientIp(new Headers())).toBe("unknown");
  });

  it("P-091 a blocked key stays blocked when many other keys arrive in the same window", () => {
    const rl = createRateLimiter({ limit: 1, windowMs: 60_000 });
    expect(rl.take("attacker", 0)).toBe(true);
    expect(rl.take("attacker", 1)).toBe(false);
    for (let i = 0; i < 10_000; i++) rl.take(`2001:db8::${i.toString(16)}`, 2);
    // Finding AF-9: at maxKeys the whole map is cleared, so rotating keys (e.g. IPv6 addresses)
    // resets every caller's window, the attacker's included.
    expect(rl.take("attacker", 3)).toBe(false);
  });
});
