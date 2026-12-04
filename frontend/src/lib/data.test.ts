import { describe, expect, it } from "vitest";
import { pad, type Hex } from "viem";
import { sellerLedger } from "./data";

const SELLER = "0x6666666666666666666666666666666666666666" as const;
const BUYER = "0x7777777777777777777777777777777777777777" as const;
const BOOK = "0x3333333333333333333333333333333333333333" as const;
const tx = (n: number) => pad(`0x${n.toString(16)}`, { size: 32 }) as Hex;
const at = (blockNumber: bigint, logIndex: number, n: number) => ({ blockNumber, logIndex, transactionHash: tx(n) });

// Already-decoded logs per event, as viem's getLogs returns them.
const logs: Record<string, object[]> = {
  InvoiceCreated: [{ ...at(10n, 0, 1), args: { invoiceId: 1n, seller: SELLER, amountUsdc6: 5_000_000n, ref: pad("0x", { size: 32 }) } }],
  PaymentApplied: [{ ...at(11n, 0, 2), args: { invoiceId: 1n, buyer: BUYER, seller: SELLER, appliedUsdc6: 5_000_000n, paidUsdc6: 5_000_000n, status: 3 } }],
  RefundQueued: [
    { ...at(11n, 1, 2), args: { refundId: 0n, buyer: BUYER, invoiceId: 1n, amountUsdc6: 1n, reason: 2 } },
    { ...at(12n, 0, 3), args: { refundId: 1n, buyer: BUYER, invoiceId: 99n, amountUsdc6: 1n, reason: 1 } }, // other seller
  ],
  InvoiceCancelled: [{ ...at(13n, 0, 4), args: { invoiceId: 99n } }],
  Withdrawn: [],
};

describe("sellerLedger", () => {
  it("keeps only this seller's invoices and reads block times", async () => {
    const requested: string[] = [];
    const client = {
      getBlockNumber: async () => 20n,
      getLogs: async ({ event, args }: { event: { name: string }; args?: { seller?: string } }) => {
        requested.push(`${event.name}:${args?.seller ? "seller" : "all"}`);
        return logs[event.name];
      },
      getBlock: async ({ blockNumber }: { blockNumber: bigint }) => ({ timestamp: 1_000n + blockNumber }),
    };
    const rows = await sellerLedger(client as never, BOOK, SELLER, 0n, 2000n);
    expect(rows.map((r) => [r.event, r.invoiceId])).toEqual([["created", 1n], ["payment", 1n], ["refund_queued", 1n]]);
    expect(rows[0].timestamp).toBe(1_010n);
    expect(requested).toEqual(expect.arrayContaining(["InvoiceCreated:seller", "PaymentApplied:seller", "Withdrawn:seller", "RefundQueued:all"]));
  });
});
