// Pure decoders for both bridge paths (nativeTokenRemote only on ictt). Logs are matched by emitter address first, so an event with
// the same signature from another contract is never taken for ours.
import { decodeEventLog, isAddressEqual, type Address, type Hex, type Log } from "viem";
import { invoiceBookAbi } from "@/abi/invoiceBook";
import { teleporterAbi, tokenTransferrerCallAbi } from "@/abi/external";
import { payRouterAbi } from "@/abi/payRouter";
import { ulakGatewayAbi } from "@/abi/ulakGateway";
import type { L1Outcome, PaymentApplied, RefundQueued } from "./types";

type Addrs = { invoiceBook: Address; nativeTokenRemote?: Address; teleporter: Address };

/**
 * Invoice id paid by a source-chain tx: the `PaymentSent` event of the payee (UlakGateway or
 * PayRouter, both emit it with the invoice id first). null when the tx is not a payment of ours.
 */
export function paidInvoiceIdFromLogs(logs: readonly Pick<Log, "address" | "topics" | "data">[], payee: Address): bigint | null {
  for (const log of logs) {
    if (!isAddressEqual(log.address, payee)) continue;
    for (const abi of [ulakGatewayAbi, payRouterAbi]) {
      try {
        const e = decodeEventLog({ abi, topics: log.topics as never, data: log.data });
        if (e.eventName === "PaymentSent") return (e.args as { invoiceId: bigint }).invoiceId;
      } catch {
        // not this contract's PaymentSent
      }
    }
  }
  return null;
}

/** messageID of the Teleporter message the PayRouter / UlakGateway tx sent to `destination`. */
export function messageIdFromLogs(
  logs: readonly Pick<Log, "address" | "topics" | "data">[],
  teleporter: Address,
  destination: Hex,
): Hex | null {
  for (const log of logs) {
    if (!isAddressEqual(log.address, teleporter)) continue;
    try {
      const e = decodeEventLog({ abi: teleporterAbi, topics: log.topics as never, data: log.data });
      if (e.eventName === "SendCrossChainMessage" && e.args.destinationBlockchainID.toLowerCase() === destination.toLowerCase())
        return e.args.messageID;
    } catch {
      // not a Teleporter event we know
    }
  }
  return null;
}

/** Classify the L1 delivery tx of `messageId`. */
export function decodeL1Outcome(
  logs: readonly Pick<Log, "address" | "topics" | "data">[],
  l1TxHash: Hex,
  messageId: Hex,
  a: Addrs,
): L1Outcome {
  let applied: PaymentApplied | undefined;
  const refunds: RefundQueued[] = [];
  let failed: bigint | undefined;
  let executionFailed = false;

  for (const log of logs) {
    const topics = log.topics as never;
    if (isAddressEqual(log.address, a.teleporter)) {
      try {
        const e = decodeEventLog({ abi: teleporterAbi, topics, data: log.data });
        if (e.eventName === "MessageExecutionFailed" && e.args.messageID === messageId) executionFailed = true;
      } catch {}
    } else if (a.nativeTokenRemote && isAddressEqual(log.address, a.nativeTokenRemote)) {
      try {
        const e = decodeEventLog({ abi: tokenTransferrerCallAbi, topics, data: log.data });
        if (e.eventName === "CallFailed" && isAddressEqual(e.args.recipientContract, a.invoiceBook))
          failed = e.args.amount;
      } catch {}
    } else if (isAddressEqual(log.address, a.invoiceBook)) {
      try {
        const e = decodeEventLog({ abi: invoiceBookAbi, topics, data: log.data });
        if (e.eventName === "PaymentApplied") applied = { ...e.args };
        if (e.eventName === "RefundQueued") refunds.push({ ...e.args });
      } catch {}
    }
  }

  if (executionFailed) return { kind: "executionFailed", l1TxHash };
  if (failed !== undefined) return { kind: "treasury", l1TxHash, amount: failed };
  if (applied) return { kind: "applied", l1TxHash, applied, refunds };
  if (refunds.length) return { kind: "refunded", l1TxHash, refunds };
  return { kind: "unknown", l1TxHash };
}
