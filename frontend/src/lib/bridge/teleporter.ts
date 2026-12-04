// Shared Teleporter adapter. Both bridge modes submit through /api/pay, find the message by the
// Fuji SendCrossChainMessage, and read the outcome from the L1 delivery tx:
//   ictt:   PayRouter -> ERC20TokenHome -> Teleporter -> NativeTokenRemote -> InvoiceBook
//   oneway: UlakGateway -> Teleporter -> UlakMinter (nativeMinter) -> InvoiceBook
import { getAbiItem, type Address, type Hex, type PublicClient, type TransactionReceipt } from "viem";
import { teleporterAbi } from "@/abi/external";
import { findLatestLog } from "../logs";
import { decodeL1Outcome, messageIdFromLogs, paidInvoiceIdFromLogs } from "./decode";
import type { BridgeAdapter, L1Outcome, SignedPayment } from "./types";

export type TeleporterAdapterConfig = {
  l1Client: Pick<PublicClient, "readContract" | "getBlockNumber" | "getLogs" | "getTransactionReceipt">;
  teleporter: Address;
  l1BlockchainId: Hex;
  invoiceBook: Address;
  /** The contract that redeems the authorization and emits PaymentSent (UlakGateway / PayRouter). */
  payee: Address;
  /** ictt only: its CallFailed events mean InvoiceBook reverted and ICTT paid the treasury. */
  nativeTokenRemote?: Address;
  /** Lower bound for the L1 search when no better block is known (InvoiceBook deploy block). */
  defaultFromBlock: bigint;
  chunk: bigint;
  refundsDeliverable: boolean;
  submitUrl?: string;
  fetchImpl?: typeof fetch;
};

const receiveEvent = getAbiItem({ abi: teleporterAbi, name: "ReceiveCrossChainMessage" });

export function createTeleporterAdapter(id: string, c: TeleporterAdapterConfig): BridgeAdapter {
  return {
    id,
    refundsDeliverable: c.refundsDeliverable,

    async submit(payment: SignedPayment) {
      const res = await (c.fetchImpl ?? fetch)(c.submitUrl ?? "/api/pay", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payment),
      });
      const body = (await res.json().catch(() => ({}))) as { txHash?: Hex; error?: string };
      if (!res.ok || !body.txHash) throw new Error(body.error ?? `Payment API error (${res.status})`);
      return { txHash: body.txHash };
    },

    messageIdFromReceipt(receipt: TransactionReceipt) {
      return messageIdFromLogs(receipt.logs, c.teleporter, c.l1BlockchainId);
    },

    invoiceIdFromReceipt(receipt: TransactionReceipt) {
      return paidInvoiceIdFromLogs(receipt.logs, c.payee);
    },

    async findOutcome(messageId: Hex, opts?: { fromBlock?: bigint }): Promise<L1Outcome | null> {
      const received = await c.l1Client.readContract({
        address: c.teleporter,
        abi: teleporterAbi,
        functionName: "messageReceived",
        args: [messageId],
      });
      if (!received) return null;
      const log = await findLatestLog(c.l1Client, {
        address: c.teleporter,
        event: receiveEvent,
        args: { messageID: messageId },
        fromBlock: opts?.fromBlock ?? c.defaultFromBlock,
        chunk: c.chunk,
      });
      if (!log?.transactionHash) return null; // received but the log is not visible yet
      const receipt = await c.l1Client.getTransactionReceipt({ hash: log.transactionHash });
      return decodeL1Outcome(receipt.logs, log.transactionHash, messageId, {
        invoiceBook: c.invoiceBook,
        nativeTokenRemote: c.nativeTokenRemote,
        teleporter: c.teleporter,
      });
    },
  };
}
