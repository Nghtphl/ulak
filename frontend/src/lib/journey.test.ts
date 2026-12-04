import { describe as d, expect, it } from "vitest";
import { pad, type Hex } from "viem";
import { describe as describeJourney, initialJourney, isTerminal, reduce, type JourneyEvent, type JourneyState } from "./journey";

const TX = pad("0x01", { size: 32 }) as Hex;
const MSG = pad("0x02", { size: 32 }) as Hex;
const run = (events: JourneyEvent[], s: JourneyState = initialJourney()) => events.reduce(reduce, s);
const applied = { kind: "applied" as const, l1TxHash: TX, applied: { invoiceId: 1n, buyer: TX.slice(0, 42) as Hex, seller: TX.slice(0, 42) as Hex, appliedUsdc6: 1n, paidUsdc6: 1n, status: 3 }, refunds: [] };

d("journey", () => {
  it("happy path", () => {
    const s = run([
      { type: "SIGN_REQUESTED", at: 1 },
      { type: "SIGNED", at: 2 },
      { type: "SUBMITTED", at: 3, txHash: TX },
      { type: "RECEIPT", at: 4, success: true, messageId: MSG },
      { type: "OUTCOME", at: 5, outcome: applied },
    ]);
    expect(s).toMatchObject({ stage: "recorded", txHash: TX, messageId: MSG, outcome: { kind: "applied" } });
    expect(isTerminal(s)).toBe(true);
  });

  it("signature rejected, then retry", () => {
    const s = run([{ type: "SIGN_REQUESTED", at: 1 }, { type: "SIGN_REJECTED", at: 2 }]);
    expect(s.stage).toBe("rejected");
    expect(reduce(s, { type: "SIGN_REQUESTED", at: 3 }).stage).toBe("signing");
  });

  it("API / simulation failure", () => {
    const s = run([{ type: "SIGN_REQUESTED", at: 1 }, { type: "SIGNED", at: 2 }, { type: "FAILED", at: 3, error: "The signature has expired." }]);
    expect(s).toMatchObject({ stage: "failed", error: "The signature has expired." });
  });

  it("reverted C-Chain tx and missing message", () => {
    const base = run([{ type: "RESUME", at: 1, txHash: TX }]);
    expect(reduce(base, { type: "RECEIPT", at: 2, success: false, messageId: null }).error).toMatch(/reverted/);
    expect(reduce(base, { type: "RECEIPT", at: 2, success: true, messageId: null }).error).toMatch(/No cross-chain/);
  });

  it("timeout keeps progress and can still complete", () => {
    let s = run([{ type: "RESUME", at: 0, txHash: TX }, { type: "RECEIPT", at: 1, success: true, messageId: MSG }]);
    s = reduce(s, { type: "TICK", at: 1 + 10 * 60_000 }); // exactly at the limit: not yet
    expect(s.stage).toBe("relayed");
    s = reduce(s, { type: "TICK", at: 2 + 10 * 60_000 });
    expect(s).toMatchObject({ stage: "timeout", timedOutIn: "relayed", messageId: MSG });
    expect(describeJourney(s, true)).toMatch(/longer than usual/);
    s = reduce(s, { type: "OUTCOME", at: 3 + 10 * 60_000, outcome: applied });
    expect(s.stage).toBe("recorded");
  });

  it("ignores out-of-order events", () => {
    const s = initialJourney();
    expect(reduce(s, { type: "OUTCOME", at: 1, outcome: applied })).toBe(s);
    expect(reduce(s, { type: "SUBMITTED", at: 1, txHash: TX })).toBe(s);
  });

  it("describes refunds by bridge mode", () => {
    const s = { ...initialJourney(), stage: "recorded" as const, outcome: { kind: "refunded" as const, l1TxHash: TX, refunds: [] } };
    expect(describeJourney(s, true)).toMatch(/will be sent back/);
    expect(describeJourney(s, false)).toMatch(/Queued: returns when the C-Chain exit opens\./);
    expect(describeJourney(s, false)).not.toMatch(/Refunded|sent back/);
    expect(describeJourney({ ...s, outcome: { kind: "treasury", l1TxHash: TX, amount: 1n } }, true)).toMatch(/treasury/);
  });
});
