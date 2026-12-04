// Values for the on-chain proof (landing) and the reserve strip (/seller, /pay).
// One-way bridge: "Locked on C-Chain" = UlakGateway.totalLockedUsdc6, "Supply on Ulak" = minted plus
// the unbacked genesis supply, "Fees to treasury" = eth_getBalance(TREASURY). The gateway is not
// deployed yet, so the data connection is added after the merge (see NOTES-ui.md).
import { formatUsdc } from "@/lib/amount";

export type ProofValue =
  | { status: "loading" }
  | { status: "error" }
  /** Not readable in this build (no address yet); `reason` is shown under the dash. */
  | { status: "missing"; reason: string }
  | { status: "ok"; usdc6: bigint; href?: string; block?: bigint };

export type ProofValues = { locked: ProofValue; supply: ProofValue; treasury: ProofValue };

/** Used until the data connection exists. Honest: nothing is read, nothing is made up. */
export const PROOF_NOT_CONNECTED: ProofValues = {
  locked: { status: "missing", reason: "UlakGateway is not deployed yet." },
  supply: { status: "missing", reason: "Read after the gateway is live." },
  treasury: { status: "missing", reason: "Treasury address not configured." },
};

/** The sentence is derived from the numbers; it never claims full backing while backing is short. */
export function proofSentence(v: ProofValues): string {
  if (v.locked.status === "ok" && v.supply.status === "ok") {
    if (v.locked.usdc6 >= v.supply.usdc6) return "Every USDC on Ulak L1 is backed by USDC locked on C-Chain.";
    return `Backing: ${formatUsdc(v.locked.usdc6)} of ${formatUsdc(v.supply.usdc6)} USDC locked on C-Chain.`;
  }
  return "Compare what is locked on C-Chain with what exists on Ulak L1.";
}

/** Shortfall in USDC6 when both values are known and supply exceeds what is locked. */
export function shortfall(v: ProofValues): bigint | null {
  if (v.locked.status !== "ok" || v.supply.status !== "ok") return null;
  return v.supply.usdc6 > v.locked.usdc6 ? v.supply.usdc6 - v.locked.usdc6 : null;
}
