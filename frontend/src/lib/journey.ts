// Payment journey as a pure state machine:
//   idle -> signing -> signed -> submitted (C-Chain tx) -> relayed (Teleporter messageID)
//        -> recorded (L1 outcome)
// Failure branches: rejected (signature refused), failed (API/simulation/revert), timeout
// (still pending after a deadline; later events can still complete it). The tx hash is all
// that is needed to resume after a reload.
import type { Hex } from "viem";
import type { L1Outcome } from "./bridge/types";

export type Stage = "idle" | "signing" | "signed" | "submitted" | "relayed" | "recorded" | "rejected" | "failed" | "timeout";

export type JourneyState = {
  stage: Stage;
  /** When the current stage started (ms). */
  since: number;
  txHash?: Hex;
  messageId?: Hex;
  outcome?: L1Outcome;
  error?: string;
  /** Stage the timeout happened in. */
  timedOutIn?: Stage;
};

export type JourneyEvent =
  | { type: "SIGN_REQUESTED"; at: number }
  | { type: "SIGNED"; at: number }
  | { type: "SIGN_REJECTED"; at: number }
  | { type: "SUBMITTED"; at: number; txHash: Hex }
  | { type: "FAILED"; at: number; error: string }
  | { type: "RECEIPT"; at: number; success: boolean; messageId: Hex | null }
  | { type: "OUTCOME"; at: number; outcome: L1Outcome }
  | { type: "TICK"; at: number }
  | { type: "RESUME"; at: number; txHash: Hex }
  | { type: "RESET"; at: number };

/** How long a stage may last before the UI says "taking longer than expected". */
export const STAGE_TIMEOUT_MS: Partial<Record<Stage, number>> = {
  submitted: 2 * 60_000, // C-Chain receipt
  relayed: 10 * 60_000, // relayer delivery to the L1
};

export const initialJourney = (at = 0): JourneyState => ({ stage: "idle", since: at });

const to = (s: JourneyState, stage: Stage, at: number, patch: Partial<JourneyState> = {}): JourneyState => ({
  ...s,
  ...patch,
  stage,
  since: at,
  timedOutIn: undefined,
});

/** The stage a timed-out journey is really in (timeouts do not lose progress). */
const effective = (s: JourneyState): Stage => (s.stage === "timeout" ? s.timedOutIn! : s.stage);

export function reduce(s: JourneyState, e: JourneyEvent): JourneyState {
  const stage = effective(s);
  switch (e.type) {
    case "RESET":
      return initialJourney(e.at);
    case "RESUME":
      return { stage: "submitted", since: e.at, txHash: e.txHash };
    case "SIGN_REQUESTED":
      return stage === "idle" || stage === "rejected" || stage === "failed" ? { stage: "signing", since: e.at } : s;
    case "SIGNED":
      return stage === "signing" ? to(s, "signed", e.at) : s;
    case "SIGN_REJECTED":
      return stage === "signing" ? to(s, "rejected", e.at, { error: "You rejected the signature in the wallet." }) : s;
    case "SUBMITTED":
      return stage === "signed" ? to(s, "submitted", e.at, { txHash: e.txHash, error: undefined }) : s;
    case "FAILED":
      return stage === "recorded" ? s : to(s, "failed", e.at, { error: e.error });
    case "RECEIPT":
      if (stage !== "submitted") return s;
      if (!e.success) return to(s, "failed", e.at, { error: "The C-Chain transaction reverted." });
      if (!e.messageId) return to(s, "failed", e.at, { error: "No cross-chain message in the C-Chain transaction." });
      return to(s, "relayed", e.at, { messageId: e.messageId });
    case "OUTCOME":
      return stage === "relayed" ? to(s, "recorded", e.at, { outcome: e.outcome }) : s;
    case "TICK": {
      const limit = STAGE_TIMEOUT_MS[s.stage];
      return limit !== undefined && e.at - s.since > limit ? { ...s, stage: "timeout", timedOutIn: s.stage } : s;
    }
  }
}

/**
 * A resumed tx (?tx= or localStorage) must pay the invoice on the page. Returns the reason to drop
 * it, or null when it does. Without this, any payment's receipt could be shown as this invoice's.
 */
export function receiptMismatch(paidInvoiceId: bigint | null, pageInvoiceId: string): string | null {
  if (paidInvoiceId === null) return "The transaction in this link is not a payment to an Ulak invoice, so it was ignored.";
  if (paidInvoiceId.toString() !== BigInt(pageInvoiceId).toString())
    return `The transaction in this link pays invoice #${paidInvoiceId}, not this invoice, so it was ignored.`;
  return null;
}

export const isTerminal = (s: JourneyState) => s.stage === "recorded" || s.stage === "failed" || s.stage === "rejected";

/** One line for the UI. `refundsDeliverable` is false in oneway mode. */
export function describe(s: JourneyState, refundsDeliverable: boolean): string {
  const refundNote = refundsDeliverable
    ? "The refund is queued on the L1 and will be sent back to your C-Chain address."
    : "Queued: returns when the C-Chain exit opens.";
  switch (s.stage) {
    case "idle": return "Ready to sign.";
    case "signing": return "Confirm the signature in your wallet.";
    case "signed": return "Signed. Sending the payment...";
    case "submitted": return "Payment sent on Fuji C-Chain. Waiting for the receipt...";
    case "relayed": return "Bridging to the Ulak L1...";
    case "rejected":
    case "failed": return s.error ?? "Something went wrong.";
    case "timeout":
      return s.timedOutIn === "relayed"
        ? "The bridge is taking longer than usual. Your payment is safe; this page keeps checking."
        : "The C-Chain receipt is taking longer than usual. This page keeps checking.";
    case "recorded": {
      const o = s.outcome!;
      if (o.kind === "applied")
        return o.refunds.length ? `Payment recorded. The overpaid part was not applied. ${refundNote}` : "Payment recorded on the invoice.";
      if (o.kind === "refunded") return `The payment could not be applied to the invoice. ${refundNote}`;
      if (o.kind === "treasury") return "The invoice contract refused the payment; the funds went to the Ulak treasury on the L1. Contact the seller.";
      if (o.kind === "executionFailed") return "The message reached the L1 but did not execute. It can be retried there.";
      return "The message reached the L1, but no invoice event was found.";
    }
  }
}
