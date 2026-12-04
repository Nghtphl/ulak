import { formatUsdc } from "@/lib/amount";

/** Display only: at least two decimals, like a receipt (7 → 7.00, 0.0021 stays). */
export function usdc(v: bigint): string {
  const s = formatUsdc(v);
  const [w, f = ""] = s.split(".");
  return `${w}.${f.padEnd(2, "0")}`;
}
