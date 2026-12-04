import { describe, expect, it } from "vitest";
import { pad, type Hex } from "viem";
import { buildLedger, csvCell, toCsv } from "./csv";
import { encodeRef } from "./ref";

const tx = (n: number) => pad(`0x${n.toString(16)}`, { size: 32 }) as Hex;
const BUYER = "0x7777777777777777777777777777777777777777" as const;

const ledger = buildLedger(
  {
    created: [{ blockNumber: 10n, logIndex: 0, transactionHash: tx(1), invoiceId: 1n, amountUsdc6: 10_000_000n, ref: encodeRef("INV, \"A\"") }],
    applied: [
      { blockNumber: 12n, logIndex: 3, transactionHash: tx(2), invoiceId: 1n, buyer: BUYER, appliedUsdc6: 4_000_000n, paidUsdc6: 4_000_000n, status: 2 },
      { blockNumber: 15n, logIndex: 1, transactionHash: tx(3), invoiceId: 1n, buyer: BUYER, appliedUsdc6: 6_000_000n, paidUsdc6: 10_000_000n, status: 3 },
    ],
    refunds: [{ blockNumber: 15n, logIndex: 2, transactionHash: tx(3), invoiceId: 1n, buyer: BUYER, amountUsdc6: 500_000n, reason: 2 }],
    cancelled: [],
    withdrawn: [{ blockNumber: 20n, logIndex: 0, transactionHash: tx(4), amountUsdc6: 10_000_000n }],
  },
  new Map([[10n, 1_767_225_600n], [12n, 1_767_225_660n], [15n, 1_767_225_720n], [20n, 1_767_225_780n]]),
);

describe("ledger", () => {
  it("orders by block and log index", () => {
    expect(ledger.map((r) => r.event)).toEqual(["created", "payment", "payment", "refund_queued", "withdrawn"]);
    expect(ledger[3]).toMatchObject({ status: "Refund: Overpayment", ref: 'INV, "A"' });
  });
});

describe("toCsv", () => {
  const csv = toCsv(ledger);
  const lines = csv.trimEnd().split("\r\n");

  it("header and one line per event", () => {
    expect(lines[0]).toBe("invoice_id,event,ref,amount_usdc,paid_usdc,status,buyer,tx_hash,time_utc");
    expect(lines).toHaveLength(6);
  });

  it("formats amounts, quotes and times", () => {
    expect(lines[1]).toBe(`1,created,"INV, ""A""",10,0,Open,,${tx(1)},2026-01-01T00:00:00.000Z`);
    expect(lines[3]).toBe(`1,payment,"INV, ""A""",6,10,Paid,${BUYER},${tx(3)},2026-01-01T00:02:00.000Z`);
    expect(lines[5]).toBe(`,withdrawn,,10,,Withdrawn,,${tx(4)},2026-01-01T00:03:00.000Z`);
  });

  it("neutralises spreadsheet formulas", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-1")).toBe("'-1");
    expect(csvCell("a\nb")).toBe('"a\nb"');
  });
});
