import { describe, expect, it } from "vitest";
import { parseInvoiceInput } from "../PayLookup";
import { PROOF_NOT_CONNECTED, proofSentence, shortfall } from "../proof/proof";
import { journeySteps } from "../receipt/journeySteps";

describe("proofSentence", () => {
  it("never claims full backing while locked < supply", () => {
    const v = { locked: { status: "ok", usdc6: 0n }, supply: { status: "ok", usdc6: 5_000_000n }, treasury: { status: "error" } } as const;
    expect(proofSentence(v)).toBe("Backing: 0.00 of 5.00 USDC locked on C-Chain.");
    expect(shortfall(v)).toBe(5_000_000n);
  });
  it("says backed only when locked >= supply", () => {
    const v = { locked: { status: "ok", usdc6: 5_000_000n }, supply: { status: "ok", usdc6: 5_000_000n }, treasury: { status: "loading" } } as const;
    expect(proofSentence(v)).toMatch(/^Every USDC/);
    expect(shortfall(v)).toBeNull();
  });
  it("is neutral without data", () => expect(proofSentence(PROOF_NOT_CONNECTED)).not.toMatch(/backed/));
});

describe("parseInvoiceInput", () => {
  it.each([["12", "12"], ["#12", "12"], [" https://x.app/pay/12?tx=0xab ", "12"], ["/pay/7/", "7"], ["abc", null], ["", null], ["12a", null]])("%s → %s", (i, o) =>
    expect(parseInvoiceInput(i)).toBe(o),
  );
});

describe("journeySteps", () => {
  it("marks the C-Chain step active while waiting for the receipt", () =>
    expect(journeySteps({ stage: "submitted", since: 0, txHash: "0x01" })).toEqual(["done", "active", "todo", "todo"]));
  it("places a submission failure on the C-Chain step", () =>
    expect(journeySteps({ stage: "failed", since: 0, error: "x" }, "signed")).toEqual(["done", "warn", "todo", "todo"]));
  it("places a wallet failure on the first step", () =>
    expect(journeySteps({ stage: "failed", since: 0, error: "x" }, "signing")).toEqual(["warn", "todo", "todo", "todo"]));
  it("keeps progress through a relaying timeout", () =>
    expect(journeySteps({ stage: "timeout", timedOutIn: "relayed", since: 0 })).toEqual(["done", "done", "active", "todo"]));
});
