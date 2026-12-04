// The bridge sits behind this interface: a new bridge mode or a new L1 should only need a new
// adapter and config, not changes in pages or the journey state machine.
import type { Address, Hex, TransactionReceipt } from "viem";

export type PaymentApplied = {
  invoiceId: bigint;
  buyer: Address;
  seller: Address;
  appliedUsdc6: bigint;
  paidUsdc6: bigint;
  status: number;
};

export type RefundQueued = {
  refundId: bigint;
  buyer: Address;
  invoiceId: bigint;
  amountUsdc6: bigint;
  reason: number;
};

/** What happened on the L1 once the message arrived. */
export type L1Outcome =
  /** Payment applied; an overpayment also queues a refund of the excess in the same tx. */
  | { kind: "applied"; l1TxHash: Hex; applied: PaymentApplied; refunds: RefundQueued[] }
  /** Nothing applied, the whole amount was queued for refund (KYC, invalid invoice, ...). */
  | { kind: "refunded"; l1TxHash: Hex; refunds: RefundQueued[] }
  /** ictt only: InvoiceBook.receiveTokens reverted; ICTT sent the funds to TREASURY_L1. */
  | { kind: "treasury"; l1TxHash: Hex; amount: bigint }
  /** Teleporter received the message but execution failed; it can be retried on the L1. */
  | { kind: "executionFailed"; l1TxHash: Hex }
  /** Delivered, but none of the expected events were found. */
  | { kind: "unknown"; l1TxHash: Hex };

export type SignedPayment = {
  invoiceId: string;
  seller: Address;
  salt: Hex;
  from: Address;
  value: string;
  validAfter: string;
  validBefore: string;
  nonce: Hex;
  signature: Hex;
};

export interface BridgeAdapter {
  readonly id: string;
  /** Whether refunds can travel back to the buyer on C-Chain. */
  readonly refundsDeliverable: boolean;
  /** Send a signed payment; returns the source-chain tx hash as soon as it is broadcast. */
  submit(payment: SignedPayment): Promise<{ txHash: Hex }>;
  /** Cross-chain message id from the source-chain receipt, or null if there is none. */
  messageIdFromReceipt(receipt: TransactionReceipt): Hex | null;
  /** Invoice id the source-chain tx paid (its PaymentSent), or null if it is not a payment. */
  invoiceIdFromReceipt(receipt: TransactionReceipt): bigint | null;
  /** The L1 outcome for a message, or null while it is not delivered yet. */
  findOutcome(messageId: Hex, opts?: { fromBlock?: bigint }): Promise<L1Outcome | null>;
}
