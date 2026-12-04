import { describe, expect, it } from "vitest";
import { pad, type Abi, type Address, type Hex } from "viem";
import { invoiceBookAbi } from "@/abi/invoiceBook";
import { teleporterAbi, tokenTransferrerCallAbi } from "@/abi/external";
import { makeLog } from "@/test/logs";
import { decodeL1Outcome, messageIdFromLogs } from "./decode";

const BOOK: Address = "0x3333333333333333333333333333333333333333";
const REMOTE: Address = "0x2222222222222222222222222222222222222222";
const TELEPORTER: Address = "0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf";
const OTHER: Address = "0x9999999999999999999999999999999999999999";
const BUYER: Address = "0x7777777777777777777777777777777777777777";
const SELLER: Address = "0x6666666666666666666666666666666666666666";
const L1: Hex = "0x15bae24fa3f828b4b5ebe4f98692bd0d5117b2f5a8c55e198a27f44fb24523c3";
const MSG: Hex = pad("0xabc1", { size: 32 });
const TX: Hex = pad("0x01", { size: 32 });
const addrs = { invoiceBook: BOOK, nativeTokenRemote: REMOTE, teleporter: TELEPORTER };

const teleMsg = {
  messageNonce: 1n,
  originSenderAddress: OTHER,
  destinationBlockchainID: L1,
  destinationAddress: REMOTE,
  requiredGasLimit: 310_000n,
  allowedRelayerAddresses: [],
  receipts: [],
  message: "0x",
};

const applied = (status = 2) =>
  makeLog(invoiceBookAbi as Abi, "PaymentApplied", {
    invoiceId: 42n, buyer: BUYER, seller: SELLER, appliedUsdc6: 5_000_000n, paidUsdc6: 5_000_000n, status,
  }, BOOK);
const refund = (reason: number, amount = 1_000_000n, emitter = BOOK) =>
  makeLog(invoiceBookAbi as Abi, "RefundQueued", { refundId: 0n, buyer: BUYER, invoiceId: 42n, amountUsdc6: amount, reason }, emitter);

describe("messageIdFromLogs", () => {
  const send = (dest: Hex, emitter: Address) =>
    makeLog(teleporterAbi as Abi, "SendCrossChainMessage", {
      messageID: MSG, destinationBlockchainID: dest, message: teleMsg, feeInfo: { feeTokenAddress: OTHER, amount: 0n },
    }, emitter);

  it("finds the Teleporter message to the L1", () => {
    expect(messageIdFromLogs([send(L1, TELEPORTER)], TELEPORTER, L1)).toBe(MSG);
  });
  it("ignores another emitter and another destination", () => {
    expect(messageIdFromLogs([send(L1, OTHER)], TELEPORTER, L1)).toBeNull();
    expect(messageIdFromLogs([send(pad("0x01", { size: 32 }), TELEPORTER)], TELEPORTER, L1)).toBeNull();
  });
});

describe("decodeL1Outcome", () => {
  it("applied", () => {
    const o = decodeL1Outcome([applied()], TX, MSG, addrs);
    expect(o).toMatchObject({ kind: "applied", applied: { invoiceId: 42n, appliedUsdc6: 5_000_000n, status: 2 }, refunds: [] });
  });

  it("overpayment: applied and a refund in the same tx", () => {
    const o = decodeL1Outcome([applied(3), refund(2)], TX, MSG, addrs);
    expect(o.kind).toBe("applied");
    if (o.kind === "applied") expect(o.refunds).toHaveLength(1);
  });

  it("refunded only (buyer not verified)", () => {
    expect(decodeL1Outcome([refund(0, 5_000_000n)], TX, MSG, addrs)).toMatchObject({ kind: "refunded", refunds: [{ reason: 0 }] });
  });

  it("treasury fallback (CallFailed from the remote)", () => {
    const log = makeLog(tokenTransferrerCallAbi as Abi, "CallFailed", { recipientContract: BOOK, amount: 7n }, REMOTE);
    expect(decodeL1Outcome([log], TX, MSG, addrs)).toMatchObject({ kind: "treasury", amount: 7n });
  });

  it("execution failed (retryable)", () => {
    const log = makeLog(teleporterAbi as Abi, "MessageExecutionFailed", { messageID: MSG, sourceBlockchainID: L1, message: teleMsg }, TELEPORTER);
    expect(decodeL1Outcome([log], TX, MSG, addrs).kind).toBe("executionFailed");
  });

  it("ignores look-alike events from other contracts", () => {
    expect(decodeL1Outcome([refund(0, 1n, OTHER)], TX, MSG, addrs).kind).toBe("unknown");
  });
});
