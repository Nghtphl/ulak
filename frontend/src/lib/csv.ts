// Seller ledger from L1 events, and its CSV export.
import type { Address, Hex } from "viem";
import { formatUsdc } from "./amount";
import { refundReasonName, statusName } from "./invoice";
import { decodeRef } from "./ref";

type Pos = { blockNumber: bigint; logIndex: number; transactionHash: Hex };

export type LedgerInput = {
  created: (Pos & { invoiceId: bigint; amountUsdc6: bigint; ref: Hex })[];
  applied: (Pos & { invoiceId: bigint; buyer: Address; appliedUsdc6: bigint; paidUsdc6: bigint; status: number })[];
  refunds: (Pos & { invoiceId: bigint; buyer: Address; amountUsdc6: bigint; reason: number })[];
  cancelled: (Pos & { invoiceId: bigint })[];
  withdrawn: (Pos & { amountUsdc6: bigint })[];
};

export type LedgerRow = Pos & {
  invoiceId: bigint | null;
  event: "created" | "payment" | "refund_queued" | "cancelled" | "withdrawn";
  ref: string;
  amountUsdc6: bigint;
  paidUsdc6: bigint | null;
  status: string;
  buyer: Address | null;
  timestamp: bigint | null;
};

/** One row per event, oldest first. `timestamps` maps block number -> unix seconds. */
export function buildLedger(i: LedgerInput, timestamps: Map<bigint, bigint>): LedgerRow[] {
  const refOf = new Map(i.created.map((c) => [c.invoiceId, decodeRef(c.ref)]));
  const ts = (p: Pos) => timestamps.get(p.blockNumber) ?? null;
  const rows: LedgerRow[] = [
    ...i.created.map((e) => ({ ...pos(e), invoiceId: e.invoiceId, event: "created" as const, ref: refOf.get(e.invoiceId) ?? "", amountUsdc6: e.amountUsdc6, paidUsdc6: 0n, status: "Open", buyer: null, timestamp: ts(e) })),
    ...i.applied.map((e) => ({ ...pos(e), invoiceId: e.invoiceId, event: "payment" as const, ref: refOf.get(e.invoiceId) ?? "", amountUsdc6: e.appliedUsdc6, paidUsdc6: e.paidUsdc6, status: statusName(e.status), buyer: e.buyer, timestamp: ts(e) })),
    ...i.refunds.map((e) => ({ ...pos(e), invoiceId: e.invoiceId, event: "refund_queued" as const, ref: refOf.get(e.invoiceId) ?? "", amountUsdc6: e.amountUsdc6, paidUsdc6: null, status: `Refund: ${refundReasonName(e.reason)}`, buyer: e.buyer, timestamp: ts(e) })),
    ...i.cancelled.map((e) => ({ ...pos(e), invoiceId: e.invoiceId, event: "cancelled" as const, ref: refOf.get(e.invoiceId) ?? "", amountUsdc6: 0n, paidUsdc6: null, status: "Cancelled", buyer: null, timestamp: ts(e) })),
    ...i.withdrawn.map((e) => ({ ...pos(e), invoiceId: null, event: "withdrawn" as const, ref: "", amountUsdc6: e.amountUsdc6, paidUsdc6: null, status: "Withdrawn", buyer: null, timestamp: ts(e) })),
  ];
  return rows.sort((a, b) => (a.blockNumber === b.blockNumber ? a.logIndex - b.logIndex : a.blockNumber < b.blockNumber ? -1 : 1));
}

const pos = (p: Pos): Pos => ({ blockNumber: p.blockNumber, logIndex: p.logIndex, transactionHash: p.transactionHash });

export const CSV_HEADER = ["invoice_id", "event", "ref", "amount_usdc", "paid_usdc", "status", "buyer", "tx_hash", "time_utc"];

/** RFC 4180 quoting, and a leading ' on cells a spreadsheet would run as a formula. */
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: LedgerRow[]): string {
  const lines = rows.map((r) =>
    [
      r.invoiceId?.toString() ?? "",
      r.event,
      r.ref,
      formatUsdc(r.amountUsdc6),
      r.paidUsdc6 === null ? "" : formatUsdc(r.paidUsdc6),
      r.status,
      r.buyer ?? "",
      r.transactionHash,
      r.timestamp === null ? "" : new Date(Number(r.timestamp) * 1000).toISOString(),
    ]
      .map(csvCell)
      .join(","),
  );
  return [CSV_HEADER.join(","), ...lines].join("\r\n") + "\r\n";
}
