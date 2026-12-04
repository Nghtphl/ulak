"use client";
import { usdc } from "../format";
import { useEffect, useRef } from "react";
import type { L1Outcome } from "@/lib/bridge/types";
import { NATIVE_PER_USDC6 } from "@/lib/amount";
import { refundReasonName } from "@/lib/invoice";
import { Button } from "../form/Button";

/** Refunds stay on Ulak L1 until the C-Chain exit exists. Never say "Refunded". */
export const REFUND_QUEUED_TEXT = "Queued: returns when the C-Chain exit opens.";

const REASON: Record<string, string> = {
  BuyerNotVerified: "Your wallet is not KYC-verified on Ulak",
  InvalidInvoice: "This invoice is closed or the seller does not match",
  Overpayment: "You paid more than the balance due",
  SellerNotVerified: "The seller's verification was revoked",
};

type Props = {
  outcome: L1Outcome;
  invoiceId: string;
  /** Open balance after this payment, from PaymentApplied (invoice total − paid). */
  remainingUsdc6: bigint;
  onPayRemaining: () => void;
  onPayDifferent: () => void;
};

/** The result box under the receipt. Focus moves here when it appears. */
export function Outcome({ outcome: o, invoiceId, remainingUsdc6, onPayRemaining, onPayDifferent }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);

  let tone: "ok" | "warn" | "error" = "ok";
  let title: string;
  let body: React.ReactNode;
  let partial = false;

  if (o.kind === "applied") {
    const extra = o.refunds.reduce((n, r) => n + r.amountUsdc6, 0n);
    const paid = o.applied.status === 3;
    partial = !paid && remainingUsdc6 > 0n;
    title = paid ? "Paid in full" : `${usdc(o.applied.appliedUsdc6)} USDC received`;
    body = (
      <>
        {paid
          ? `Invoice #${invoiceId} is paid. Keep this link as your receipt.`
          : remainingUsdc6 > 0n
            ? `${usdc(remainingUsdc6)} USDC is still due on invoice #${invoiceId}.`
            : `Later payments settled the rest: invoice #${invoiceId} is now paid.`}
        {extra > 0n && ` ${usdc(extra)} USDC extra went to the refund queue (reason: Overpayment). ${REFUND_QUEUED_TEXT}`}
      </>
    );
  } else if (o.kind === "refunded") {
    tone = "warn";
    const total = o.refunds.reduce((n, r) => n + r.amountUsdc6, 0n);
    const reason = refundReasonName(o.refunds[0]?.reason ?? -1);
    title = "Payment not applied: refund queued";
    body = `${REASON[reason] ?? "The invoice could not take the payment"}, so ${usdc(total)} USDC went to the refund queue on Ulak L1 (reason: ${reason}). ${REFUND_QUEUED_TEXT}`;
  } else if (o.kind === "treasury") {
    tone = "warn";
    title = "Delivered to the Ulak treasury";
    body = `The invoice contract refused the payment, so ${usdc(o.amount / NATIVE_PER_USDC6)} USDC went to the Ulak treasury on Ulak L1. Contact the seller.`;
  } else if (o.kind === "executionFailed") {
    tone = "error";
    title = "Not executed on Ulak L1";
    body = "The message reached Ulak L1 but did not execute. It can be retried there.";
  } else {
    tone = "warn";
    title = "Delivered, no invoice event";
    body = "The message reached Ulak L1, but no invoice event was found. Contact the seller with the transaction link above.";
  }

  return (
    <div className="outcome" data-tone={tone} ref={ref} tabIndex={-1} role="status">
      <strong>{title}</strong>
      <p>{body}</p>
      {partial && (
        <div className="actions-row">
          <Button variant="primary" onClick={onPayRemaining}>
            Pay the remaining {usdc(remainingUsdc6)} USDC
          </Button>
          <button type="button" className="btn-link" onClick={onPayDifferent}>
            Pay a different amount
          </button>
        </div>
      )}
    </div>
  );
}

/** The submission failed before the payment left C-Chain. */
export function FailedOutcome({ error, onRetry }: { error?: string; onRetry: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div className="outcome" data-tone="error" ref={ref} tabIndex={-1} role="alert">
      <strong>Payment not completed</strong>
      <p>{error ?? "Something went wrong."}</p>
      <Button variant="secondary" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
