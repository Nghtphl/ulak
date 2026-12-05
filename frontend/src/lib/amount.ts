// USDC amounts as 6-decimal base units (bigint). One parser for every form in the app.
import { MAX_PAYMENT_USDC6, MIN_PAYMENT_USDC6 } from "@/config/contracts";

export const USDC_DECIMALS = 6;
const UINT128_MAX = (1n << 128n) - 1n;

export type ParseResult = { ok: true; value: bigint } | { ok: false; error: string };

/**
 * "12,5" / "12.50" / "1234" -> base units. Accepts one decimal separator ("," or "."), no
 * thousands separators, signs, exponents or spaces inside. At most 6 decimals.
 */
export function parseUsdc(input: string, opts: { min?: bigint; max?: bigint } = {}): ParseResult {
  const min = opts.min ?? MIN_PAYMENT_USDC6;
  const max = opts.max ?? MAX_PAYMENT_USDC6;
  const s = input.trim();
  if (s === "") return { ok: false, error: "Enter an amount." };
  if (s.startsWith("-")) return { ok: false, error: "The amount cannot be negative." };
  const m = /^(\d+)(?:[.,](\d*))?$/.exec(s) ?? /^()[.,](\d+)$/.exec(s);
  if (!m) return { ok: false, error: "Use digits and one decimal separator, e.g. 12.50" };
  const whole = m[1] || "0";
  const frac = m[2] ?? "";
  if (frac.length > USDC_DECIMALS) return { ok: false, error: "USDC has at most 6 decimals." };
  if (whole.length > 39) return { ok: false, error: "The amount is too large." };
  const value = BigInt(whole) * 10n ** BigInt(USDC_DECIMALS) + BigInt(frac.padEnd(USDC_DECIMALS, "0") || "0");
  if (value > UINT128_MAX) return { ok: false, error: "The amount is too large." };
  if (value < min) return { ok: false, error: `The minimum is ${formatUsdc(min)} USDC.` };
  if (value > max) return { ok: false, error: `The maximum is ${formatUsdc(max)} USDC.` };
  return { ok: true, value };
}

/**
 * A partial payment that leaves less than the minimum payment due could never be completed (and a
 * Partial invoice cannot be cancelled), so it is refused (son_rotus F-007). Same rule, same words,
 * in /api/pay and in the pay form. `open` is what is still due before this payment.
 */
export function unpayableRest(value: bigint, open: bigint): string | null {
  const rest = open - value;
  if (rest <= 0n || rest >= MIN_PAYMENT_USDC6) return null;
  const advice =
    open >= 2n * MIN_PAYMENT_USDC6 ? `Pay ${formatUsdc(open)} USDC, or at most ${formatUsdc(open - MIN_PAYMENT_USDC6)} USDC.` : `Pay the full ${formatUsdc(open)} USDC.`;
  return `This would leave ${formatUsdc(rest)} USDC due, less than the ${formatUsdc(MIN_PAYMENT_USDC6)} USDC minimum payment, so the invoice could never be completed. ${advice}`;
}

/** 12500000n -> "12.5"; 10000n -> "0.01"; always "." as separator, no grouping. */
export function formatUsdc(value: bigint): string {
  const neg = value < 0n;
  const v = neg ? -value : value;
  const whole = v / 1_000_000n;
  const frac = (v % 1_000_000n).toString().padStart(USDC_DECIMALS, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole}${frac ? `.${frac}` : ""}`;
}

/** L1 native balances are 18-decimal; USDC on C-Chain is 6. */
export const NATIVE_PER_USDC6 = 10n ** 12n;
