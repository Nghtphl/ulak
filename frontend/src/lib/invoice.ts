import type { Address, Hex } from "viem";

export const INVOICE_STATUS = ["None", "Open", "Partial", "Paid", "Cancelled"] as const;
export type InvoiceStatus = (typeof INVOICE_STATUS)[number];
export const REFUND_REASON = ["BuyerNotVerified", "InvalidInvoice", "Overpayment", "SellerNotVerified"] as const;

export type Invoice = {
  seller: Address;
  status: number;
  createdAt: bigint;
  amountUsdc6: bigint;
  paidUsdc6: bigint;
  ref: Hex;
};

export const statusName = (s: number) => INVOICE_STATUS[s] ?? `Unknown(${s})`;
export const refundReasonName = (r: number) => REFUND_REASON[r] ?? `Unknown(${r})`;

export const isPayable = (inv: Invoice) => inv.status === 1 || inv.status === 2;
export const remainingUsdc6 = (inv: Invoice) => (inv.amountUsdc6 > inv.paidUsdc6 ? inv.amountUsdc6 - inv.paidUsdc6 : 0n);
