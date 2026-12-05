// POST /api/pay logic, kept free of Next.js so it can be tested with fake clients.
// Order: validate -> recompute nonce from server config -> time window -> L1 pre-checks ->
// authorization unused -> simulate pay on the payee (PayRouter in ictt, UlakGateway in oneway;
// same signature) -> send with the platform key -> return the
// hash at once (no receipt wait: Vercel time limits).
import { BaseError, HttpRequestError, InsufficientFundsError, TimeoutError, getAddress, type Address, type Hex, type PublicClient } from "viem";
import { normalizeSignature } from "@/lib/signature";
import { z } from "zod";
import { payRouterAbi } from "@/abi/payRouter";
import { ulakGatewayAbi } from "@/abi/ulakGateway";
import { usdcAbi } from "@/abi/external";
import { MAX_PAYMENT_USDC6, MIN_PAYMENT_USDC6 } from "@/config/contracts";
import { formatUsdc, unpayableRest } from "@/lib/amount";
import { getInvoice, isVerified } from "@/lib/data";
import { readableError, revertReason } from "@/lib/errors";
import { isPayable, remainingUsdc6 } from "@/lib/invoice";
import { nonceFor, payeeOf, type PayTarget } from "@/lib/pay";
import { createInflight, type Inflight } from "./inflight";

const UINT256_MAX = (1n << 256n) - 1n;
const uint = z
  .string()
  .regex(/^\d{1,78}$/, "must be a decimal integer string")
  .transform((s) => BigInt(s))
  .refine((v) => v <= UINT256_MAX, "must fit in uint256");
const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/, "must be an address").transform((s) => getAddress(s));
const bytes32 = z.string().regex(/^0x[0-9a-fA-F]{64}$/, "must be 32 bytes hex").transform((s) => s.toLowerCase() as Hex);
// 65-byte ECDSA, or longer for ERC-1271 smart wallets; capped at 2 KiB.
// 64 bytes (EIP-2098 compact) and v = 0/1 are normalized to the 65-byte v = 27/28 form USDC accepts.
const signature = z.string().regex(/^0x(?:[0-9a-fA-F]{2}){64,2048}$/, "must be a hex signature").transform((s) => normalizeSignature(s as Hex));

export const payRequestSchema = z.strictObject({
  invoiceId: uint,
  seller: address,
  salt: bytes32,
  from: address,
  value: uint,
  validAfter: uint,
  validBefore: uint,
  nonce: bytes32,
  signature,
});
export type PayRequest = z.infer<typeof payRequestSchema>;

/** A signature that expires within this margin is refused: the tx would likely land too late. */
export const MIN_VALIDITY_MARGIN_S = 30n;

export type PayConfig = {
  target: PayTarget;
  kycGate: Address;
  usdc: Address;
};

export type PayDeps = {
  config: PayConfig;
  nowSeconds: () => bigint;
  fuji: Pick<PublicClient, "readContract" | "simulateContract">;
  l1: Pick<PublicClient, "readContract">;
  /** The platform account (address for simulation; the sender signs). */
  account: Address;
  /** Broadcast the simulated request; returns the tx hash. Serialised by the caller. */
  send: (request: unknown) => Promise<Hex>;
  /** Payments sent but maybe not applied on the L1 yet; one registry per deps object by default. */
  inflight?: Inflight;
};

const registries = new WeakMap<PayDeps, Inflight>();
function inflightOf(d: PayDeps): Inflight {
  if (d.inflight) return d.inflight;
  let r = registries.get(d);
  if (!r) registries.set(d, (r = createInflight()));
  return r;
}

export type PayResult = { status: number; body: { txHash: Hex } | { error: string; code: string } };

const fail = (status: number, code: string, error: string): PayResult => ({ status, body: { error, code } });

export async function handlePay(raw: unknown, d: PayDeps): Promise<PayResult> {
  const parsed = payRequestSchema.safeParse(raw);
  if (!parsed.success) {
    const i = parsed.error.issues[0];
    return fail(400, "invalid_request", `${i?.path.join(".") || "body"}: ${i?.message ?? "invalid"}`);
  }
  const p = parsed.data;
  const c = d.config;

  if (p.value < MIN_PAYMENT_USDC6) return fail(400, "below_minimum", `The minimum payment is ${formatUsdc(MIN_PAYMENT_USDC6)} USDC.`);
  if (p.value > MAX_PAYMENT_USDC6) return fail(400, "above_maximum", `The maximum payment is ${formatUsdc(MAX_PAYMENT_USDC6)} USDC.`);

  const expected = nonceFor(c.target, { invoiceId: p.invoiceId, seller: p.seller, amountUsdc6: p.value, salt: p.salt });
  if (expected !== p.nonce) return fail(400, "nonce_mismatch", "The signed nonce does not match this invoice, seller, amount and salt.");

  const inflight = inflightOf(d);
  const authKey = `${p.from.toLowerCase()}:${p.nonce}`;
  if (inflight.sending(authKey))
    return fail(409, "authorization_in_flight", "This signature is already being sent. Follow the payment that is on its way instead of sending it again.");

  const now = d.nowSeconds();
  if (p.validBefore <= now + MIN_VALIDITY_MARGIN_S) return fail(400, "expired", "The signature has expired or is about to. Sign again.");
  if (p.validAfter >= now) return fail(400, "not_yet_valid", "The signature is not valid yet (validAfter must be in the past).");

  // L1 pre-checks. Refunds cannot reach C-Chain today, so a payment that would only be queued
  // for refund is refused here, before the buyer's USDC moves. State can still change between
  // this read and delivery; the contracts handle that case with a refund.
  // Reserved below once the amount fits; released on every refusal after that point.
  let release: (() => void) | undefined;
  const refuse = (status: number, code: string, error: string): PayResult => {
    release?.();
    return fail(status, code, error);
  };

  try {
    const inv = await getInvoice(d.l1, c.target.invoiceBook, p.invoiceId);
    if (!isPayable(inv) || inv.seller !== p.seller) return fail(409, "invoice_not_payable", "This invoice is not open for payment, or the seller does not match.");
    const remaining = remainingUsdc6(inv);
    if (p.value > remaining) return fail(409, "overpayment", `The amount is more than the open balance (${formatUsdc(remaining)} USDC).`);
    // Payments this server sent that the L1 does not show yet (F-003). Checked and reserved in
    // one synchronous step, so two requests cannot both pass with the same open balance or the
    // same signature (the check at the top only saves L1 reads; this one closes the race).
    if (inflight.sending(authKey))
      return fail(409, "authorization_in_flight", "This signature is already being sent. Follow the payment that is on its way instead of sending it again.");
    const inFlight = inflight.pending(p.invoiceId, inv.paidUsdc6);
    const open = remaining > inFlight ? remaining - inFlight : 0n;
    if (p.value > open)
      return fail(409, "payment_in_flight", `Another payment of ${formatUsdc(inFlight)} USDC to this invoice is still on its way, so only ${formatUsdc(open)} USDC is open. Wait a few seconds and reload the invoice.`);
    // A remainder below the minimum payment could never be paid, and a Partial invoice cannot be cancelled (F-007).
    const restError = unpayableRest(p.value, open);
    if (restError) return fail(409, "leaves_unpayable_rest", restError);
    release = inflight.reserve(p.invoiceId, inv.paidUsdc6, p.value, authKey);
    const [buyerOk, sellerOk] = await Promise.all([isVerified(d.l1, c.kycGate, p.from), isVerified(d.l1, c.kycGate, p.seller)]);
    if (!buyerOk) return refuse(409, "buyer_not_verified", "The paying address is not KYC-verified on Ulak.");
    if (!sellerOk) return refuse(409, "seller_not_verified", "The seller is not KYC-verified on Ulak.");
  } catch {
    return refuse(503, "l1_unavailable", "Could not read the invoice on the Ulak L1 right now. Try again in a moment.");
  }

  try {
    const used = await d.fuji.readContract({ address: c.usdc, abi: usdcAbi, functionName: "authorizationState", args: [p.from, p.nonce] });
    if (used) return refuse(409, "authorization_used", "This signature was already used.");
  } catch {
    return refuse(503, "fuji_unavailable", "Could not reach Avalanche Fuji right now. Try again in a moment.");
  }

  let request: unknown;
  try {
    const args = [p.invoiceId, p.seller, p.salt, p.from, p.value, p.validAfter, p.validBefore, p.nonce, p.signature] as const;
    const address = payeeOf(c.target);
    const sim =
      c.target.mode === "oneway"
        ? await d.fuji.simulateContract({ account: d.account, address, abi: ulakGatewayAbi, functionName: "pay", args })
        : await d.fuji.simulateContract({ account: d.account, address, abi: payRouterAbi, functionName: "pay", args });
    request = sim.request;
  } catch (err) {
    return refuse(422, revertReason(err) ? "would_revert" : "simulation_failed", revertReason(err) ? readableError(err) : "The payment could not be simulated. Try again in a moment.");
  }

  try {
    return { status: 200, body: { txHash: await d.send(request) } };
  } catch (err) {
    // No answer from the node (timeout, connection lost): the signed tx may have reached it and
    // be on its way, so it stays reserved and the buyer must not sign again (F-011).
    // A 4xx / 429 from the RPC is a definite refusal (nothing was sent); a timeout, a dropped
    // connection or a 5xx is not.
    const unknown =
      err instanceof BaseError &&
      !!err.walk((e) => e instanceof TimeoutError || (e instanceof HttpRequestError && (e.status === undefined || e.status >= 500)));
    if (unknown)
      return fail(502, "send_unconfirmed", "We could not confirm that the payment was sent: Fuji did not answer in time. Do not pay again yet. Reload this invoice in a minute to see whether it was applied.");
    release?.();
    if (err instanceof BaseError && err.walk((e) => e instanceof InsufficientFundsError))
      return fail(503, "platform_unfunded", "Ulak's payment sender is out of gas funds on Fuji. Your signature was not used and nothing was charged. Try again later.");
    return fail(502, "send_failed", "The payment could not be sent. Your signature was not used; you can retry.");
  }
}
