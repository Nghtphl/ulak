import { beforeEach, describe, expect, it, vi } from "vitest";
import { ContractFunctionExecutionError, ContractFunctionRevertedError, encodeErrorResult, keccak256, toBytes, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { payRouterAbi } from "@/abi/payRouter";
import { FUJI_USDC, L1_BLOCKCHAIN_ID } from "@/config/contracts";
import { ulakGatewayAbi } from "@/abi/ulakGateway";
import { buildAuthorization, nonceFor, payeeOf, typedData, usdcDomain, type PayTarget } from "@/lib/pay";
import { handlePay, type PayConfig, type PayDeps } from "./pay";
import { createRateLimiter } from "./rate-limit";
import { createMutex } from "./mutex";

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
const PAY_ROUTER = payeeOf(ICTT);
const SELLER: Address = "0x6666666666666666666666666666666666666666";
const NOW = 1_800_000_000n;
const buyer = privateKeyToAccount(keccak256(toBytes("ulak.vectors.test-buyer")));
const SALT: Hex = "0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

async function signedBody(over: { value?: bigint; validBefore?: bigint; invoiceId?: bigint; target?: PayTarget } = {}) {
  const value = over.value ?? 5_000_000n;
  const invoiceId = over.invoiceId ?? 42n;
  const target = over.target ?? ICTT;
  const nonce = nonceFor(target, { invoiceId, seller: SELLER, amountUsdc6: value, salt: SALT });
  const auth = buildAuthorization({ buyer: buyer.address, payee: payeeOf(target), amountUsdc6: value, nonce, nowSeconds: NOW });
  if (over.validBefore !== undefined) auth.validBefore = over.validBefore;
  const signature = await buyer.signTypedData(typedData(usdcDomain("USD Coin", "2", FUJI_USDC), auth));
  return {
    invoiceId: invoiceId.toString(), seller: SELLER, salt: SALT, from: buyer.address, value: value.toString(),
    validAfter: "0", validBefore: auth.validBefore.toString(), nonce, signature,
  };
}

type L1State = { status: number; seller: Address; amount: bigint; paid: bigint; buyerKyc: boolean; sellerKyc: boolean };

function deps(o: { l1?: Partial<L1State>; used?: boolean; simulate?: () => Promise<unknown>; send?: () => Promise<Hex>; config?: PayConfig } = {}) {
  const l1s: L1State = { status: 1, seller: SELLER, amount: 10_000_000n, paid: 0n, buyerKyc: true, sellerKyc: true, ...o.l1 };
  const simulate = vi.fn(o.simulate ?? (async () => ({ request: { simulated: true } })));
  const send = vi.fn(o.send ?? (async () => "0x" + "ab".repeat(32) as Hex));
  const d: PayDeps = {
    config: o.config ?? config,
    nowSeconds: () => NOW,
    account: "0x06C0647365b8F2Ada40BbF8ca8eE9E66bfDFcad0",
    fuji: {
      readContract: (async () => o.used ?? false) as never,
      simulateContract: simulate as never,
    },
    l1: {
      readContract: (async ({ functionName, args }: { functionName: string; args: unknown[] }) => {
        if (functionName === "getInvoice") return { seller: l1s.seller, status: l1s.status, createdAt: 1n, amountUsdc6: l1s.amount, paidUsdc6: l1s.paid, ref: "0x" + "00".repeat(32) };
        if (functionName === "isVerified") return args[0] === SELLER ? l1s.sellerKyc : l1s.buyerKyc;
        throw new Error(functionName);
      }) as never,
    },
    send,
  };
  return { d, simulate, send, l1s };
}

const code = (r: Awaited<ReturnType<typeof handlePay>>) => ("code" in r.body ? r.body.code : "ok");

describe("handlePay", () => {
  let body: Awaited<ReturnType<typeof signedBody>>;
  beforeEach(async () => {
    body = await signedBody();
  });

  it("valid request: simulates as the platform, sends once, returns the hash", async () => {
    const { d, simulate, send } = deps();
    const r = await handlePay(body, d);
    expect(r).toEqual({ status: 200, body: { txHash: "0x" + "ab".repeat(32) } });
    expect(simulate).toHaveBeenCalledWith(expect.objectContaining({ account: d.account, address: PAY_ROUTER, functionName: "pay" }));
    expect(send).toHaveBeenCalledWith({ simulated: true });
  });

  it("a Core-style signature (v = 0/1) is sent with v = 27/28", async () => {
    const { d, simulate } = deps();
    const v = parseInt(body.signature.slice(-2), 16);
    const zeroOne = body.signature.slice(0, -2) + (v - 27).toString(16).padStart(2, "0");
    const r = await handlePay({ ...body, signature: zeroOne }, d);
    expect(r.status).toBe(200);
    const sent = (simulate.mock.calls as unknown as [{ args: readonly unknown[] }][])[0][0].args.at(-1);
    expect(sent).toBe(body.signature);
  });

  it("bad nonce (different amount than signed)", async () => {
    const { d, simulate } = deps();
    const r = await handlePay({ ...body, value: "6000000" }, d);
    expect([r.status, code(r)]).toEqual([400, "nonce_mismatch"]);
    expect(simulate).not.toHaveBeenCalled();
  });

  it("expired and about-to-expire signatures", async () => {
    const { d } = deps();
    expect(code(await handlePay(await signedBody({ validBefore: NOW - 1n }), d))).toBe("expired");
    expect(code(await handlePay(await signedBody({ validBefore: NOW + 30n }), d))).toBe("expired");
  });

  it("below 0.01 USDC and above the cap", async () => {
    const { d } = deps();
    expect(code(await handlePay(await signedBody({ value: 9_999n }), d))).toBe("below_minimum");
    expect(code(await handlePay(await signedBody({ value: 10_000_000_001n }), d))).toBe("above_maximum");
  });

  it("simulation revert becomes a readable error", async () => {
    const data = encodeErrorResult({ abi: [{ type: "error", name: "Error", inputs: [{ type: "string", name: "m" }] }], errorName: "Error", args: ["FiatTokenV2: invalid signature"] });
    const err = new ContractFunctionExecutionError(new ContractFunctionRevertedError({ abi: payRouterAbi, data, functionName: "pay" }), { abi: payRouterAbi, functionName: "pay", args: [] });
    const { d, send } = deps({ simulate: async () => { throw err; } });
    const r = await handlePay(body, d);
    expect(r).toEqual({ status: 422, body: { code: "would_revert", error: "The signature is not valid for this payment." } });
    expect(send).not.toHaveBeenCalled();
  });

  it("L1 pre-checks refuse what would only be refunded", async () => {
    expect(code(await handlePay(body, deps({ l1: { status: 3 } }).d))).toBe("invoice_not_payable");
    expect(code(await handlePay(body, deps({ l1: { status: 0 } }).d))).toBe("invoice_not_payable");
    expect(code(await handlePay(body, deps({ l1: { seller: PAY_ROUTER } }).d))).toBe("invoice_not_payable");
    expect(code(await handlePay(body, deps({ l1: { paid: 6_000_000n } }).d))).toBe("overpayment");
    expect(code(await handlePay(body, deps({ l1: { buyerKyc: false } }).d))).toBe("buyer_not_verified");
    expect(code(await handlePay(body, deps({ l1: { sellerKyc: false } }).d))).toBe("seller_not_verified");
  });

  it("used authorization", async () => {
    expect(code(await handlePay(body, deps({ used: true }).d))).toBe("authorization_used");
  });

  it("send failure is reported as retryable", async () => {
    const r = await handlePay(body, deps({ send: async () => { throw new Error("nonce too low"); } }).d);
    expect(r.status).toBe(502);
    expect("error" in r.body && r.body.error).toMatch(/retry/);
  });

  it("schema: rejects extra fields, bad hex and non-objects", async () => {
    const { d } = deps();
    expect(code(await handlePay({ ...body, extra: 1 }, d))).toBe("invalid_request");
    expect(code(await handlePay({ ...body, nonce: "0x12" }, d))).toBe("invalid_request");
    expect(code(await handlePay({ ...body, value: "-1" }, d))).toBe("invalid_request");
    expect(code(await handlePay({ ...body, invoiceId: "9".repeat(78) }, d))).toBe("invalid_request");
    expect(code(await handlePay(null, d))).toBe("invalid_request");
  });
});

describe("rate limit and mutex", () => {
  it("allows `limit` per window per key", () => {
    const rl = createRateLimiter({ limit: 2, windowMs: 1000 });
    expect([rl.take("a", 0), rl.take("a", 1), rl.take("a", 2), rl.take("b", 2), rl.take("a", 1000)]).toEqual([true, true, false, true, true]);
  });

  it("runs sends one at a time, even after a failure", async () => {
    const run = createMutex();
    const order: string[] = [];
    const job = (name: string, ms: number, fail = false) => () =>
      new Promise<string>((res, rej) => setTimeout(() => { order.push(name); if (fail) rej(new Error(name)); else res(name); }, ms));
    const a = run(job("a", 20, true));
    const b = run(job("b", 1));
    await expect(a).rejects.toThrow("a");
    expect(await b).toBe("b");
    expect(order).toEqual(["a", "b"]);
  });
});

describe("handlePay, one-way bridge (UlakGateway)", () => {
  const onewayConfig: PayConfig = { ...base, target: ONEWAY };

  it("valid oneway request: simulates UlakGateway.pay with the gateway ABI and sends", async () => {
    const body = await signedBody({ target: ONEWAY });
    const { d, simulate, send } = deps({ config: onewayConfig });
    const r = await handlePay(body, d);
    expect(r.status).toBe(200);
    expect(simulate).toHaveBeenCalledWith(expect.objectContaining({ address: ONEWAY.mode === "oneway" ? ONEWAY.gateway : "", abi: ulakGatewayAbi, functionName: "pay" }));
    expect(send).toHaveBeenCalledOnce();
  });

  it("a PayRouter (ictt) nonce is refused by a oneway server, and the reverse", async () => {
    expect(code(await handlePay(await signedBody({ target: ICTT }), deps({ config: onewayConfig }).d))).toBe("nonce_mismatch");
    expect(code(await handlePay(await signedBody({ target: ONEWAY }), deps().d))).toBe("nonce_mismatch");
  });
});

describe("in-flight payments (son_rotus F-003, F-007, F-011)", () => {
  it("a second payment sent before the first reaches the L1 cannot overpay the invoice", async () => {
    const { d, send, l1s } = deps(); // amount 10, paid 0
    expect(code(await handlePay(await signedBody({ value: 6_000_000n }), d))).toBe("ok");
    // The L1 still shows paid 0: only 4 USDC is open.
    const second = await handlePay(await signedBody({ value: 5_000_000n }), d);
    expect(code(second)).toBe("payment_in_flight");
    expect(send).toHaveBeenCalledTimes(1);
    expect(code(await handlePay(await signedBody({ value: 4_000_000n }), d))).toBe("ok");
    // Both delivered: nothing is in flight any more, the invoice is fully paid.
    l1s.paid = 10_000_000n;
    l1s.status = 3;
    expect(code(await handlePay(await signedBody({ value: 1_000_000n }), d))).toBe("invoice_not_payable");
  });

  it("delivery of the first payment frees its reservation", async () => {
    const { d, l1s } = deps();
    expect(code(await handlePay(await signedBody({ value: 6_000_000n }), d))).toBe("ok");
    l1s.paid = 6_000_000n;
    l1s.status = 2;
    expect(code(await handlePay(await signedBody({ value: 4_000_000n }), d))).toBe("ok");
  });

  it("two concurrent requests that each fit the open balance: only one is sent", async () => {
    const { d, send } = deps();
    const [a, b] = await Promise.all([handlePay(await signedBody({ value: 6_000_000n }), d), handlePay(await signedBody({ value: 5_000_000n }), d)]);
    expect([code(a), code(b)].sort()).toEqual(["ok", "payment_in_flight"]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("a refused or failed send releases the reservation", async () => {
    const sim = deps({ simulate: async () => { throw new Error("boom"); } });
    expect(code(await handlePay(await signedBody({ value: 10_000_000n }), sim.d))).toBe("simulation_failed");
    sim.simulate.mockImplementation(async () => ({ request: { simulated: true } }));
    expect(code(await handlePay(await signedBody({ value: 10_000_000n }), sim.d))).toBe("ok");

    const kyc = deps({ l1: { buyerKyc: false } });
    expect(code(await handlePay(await signedBody({ value: 10_000_000n }), kyc.d))).toBe("buyer_not_verified");
    kyc.l1s.buyerKyc = true;
    expect(code(await handlePay(await signedBody({ value: 10_000_000n }), kyc.d))).toBe("ok");
  });

  it("a send with no answer keeps the reservation and does not invite a second signature (F-011)", async () => {
    const { TimeoutError } = await import("viem");
    const { d, send } = deps({ send: async () => { throw new TimeoutError({ body: {}, url: "https://fuji.example/rpc" }); } });
    const out = await handlePay(await signedBody({ value: 10_000_000n }), d);
    expect(code(out)).toBe("send_unconfirmed");
    expect("error" in out.body && out.body.error).not.toMatch(/not used|retry/);
    send.mockImplementation(async () => ("0x" + "ab".repeat(32)) as Hex);
    expect(code(await handlePay(await signedBody({ value: 10_000_000n }), d))).toBe("authorization_in_flight");
  });

  it("a payment that would leave less than the minimum due is refused, with amounts that work (F-007)", async () => {
    const { d } = deps(); // 10 open
    const out = await handlePay(await signedBody({ value: 9_995_000n }), d);
    expect(code(out)).toBe("leaves_unpayable_rest");
    expect("error" in out.body && out.body.error).toMatch(/0\.005 USDC due.*Pay 10(\.00)? USDC, or at most 9\.99 USDC/);
    expect(code(await handlePay(await signedBody({ value: 9_990_000n }), d))).toBe("ok");
  });

  it("a 429 from the RPC is a definite refusal: reservation released, retry allowed", async () => {
    const { HttpRequestError } = await import("viem");
    const { d, send } = deps({ send: async () => { throw new HttpRequestError({ url: "https://fuji.example/rpc", status: 429 }); } });
    expect(code(await handlePay(await signedBody({ value: 10_000_000n }), d))).toBe("send_failed");
    send.mockImplementation(async () => ("0x" + "ab".repeat(32)) as Hex);
    expect(code(await handlePay(await signedBody({ value: 10_000_000n }), d))).toBe("ok");
  });
});
