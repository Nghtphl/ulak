import { describe, expect, it } from "vitest";
import { pad, type Abi, type Address, type Hex } from "viem";
import { invoiceBookAbi } from "@/abi/invoiceBook";
import { makeLog } from "@/test/logs";
import { createIcttAdapter } from "./ictt";

const BOOK: Address = "0x3333333333333333333333333333333333333333";
const REMOTE: Address = "0x2222222222222222222222222222222222222222";
const TELEPORTER: Address = "0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf";
const MSG = pad("0xaa", { size: 32 }) as Hex;
const L1TX = pad("0xbb", { size: 32 }) as Hex;

function adapter(received: boolean, logBlock: bigint | null) {
  const getLogsArgs: unknown[] = [];
  const a = createIcttAdapter({
    l1Client: {
      readContract: (async () => received) as never,
      getBlockNumber: async () => 500n,
      getLogs: (async (p: { fromBlock: bigint; toBlock: bigint; args: unknown }) => {
        getLogsArgs.push(p.args);
        return logBlock !== null && logBlock >= p.fromBlock && logBlock <= p.toBlock ? [{ transactionHash: L1TX }] : [];
      }) as never,
      getTransactionReceipt: (async () => ({
        logs: [makeLog(invoiceBookAbi as Abi, "RefundQueued", { refundId: 0n, buyer: BOOK, invoiceId: 1n, amountUsdc6: 5n, reason: 0 }, BOOK)],
      })) as never,
    },
    teleporter: TELEPORTER,
    l1BlockchainId: pad("0x01", { size: 32 }),
    invoiceBook: BOOK,
    payee: REMOTE,
    nativeTokenRemote: REMOTE,
    defaultFromBlock: 0n,
    chunk: 100n,
    refundsDeliverable: false,
    fetchImpl: (async (_url: string, init: { body: string }) =>
      JSON.parse(init.body).nonce === "0xbad"
        ? new Response(JSON.stringify({ error: "The signed nonce does not match." }), { status: 400 })
        : new Response(JSON.stringify({ txHash: L1TX }), { status: 200 })) as never,
  });
  return { a, getLogsArgs };
}

describe("ictt adapter", () => {
  it("null until Teleporter marks the message received", async () => {
    const { a, getLogsArgs } = adapter(false, null);
    expect(await a.findOutcome(MSG)).toBeNull();
    expect(getLogsArgs).toHaveLength(0);
  });

  it("finds the delivery tx by messageID and decodes it", async () => {
    const { a, getLogsArgs } = adapter(true, 120n);
    expect(await a.findOutcome(MSG)).toMatchObject({ kind: "refunded", l1TxHash: L1TX });
    expect(getLogsArgs[0]).toEqual({ messageID: MSG });
  });

  it("submit returns the tx hash or throws the API error", async () => {
    const { a } = adapter(true, null);
    const p = { invoiceId: "1", seller: BOOK, salt: MSG, from: BOOK, value: "10000", validAfter: "0", validBefore: "1", nonce: MSG, signature: MSG };
    expect(await a.submit(p)).toEqual({ txHash: L1TX });
    await expect(a.submit({ ...p, nonce: "0xbad" as Hex })).rejects.toThrow(/nonce does not match/);
  });
});
