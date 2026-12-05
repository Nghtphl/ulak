import type { Hex, PublicClient } from "viem";

/**
 * Seconds between the block of the Fuji payment and the block of its L1 delivery. Both are block
 * timestamps (whole seconds), so the figure is the chains' own clock, not a stopwatch. null when
 * it cannot be right (L1 block before the Fuji block, or over a day: a late redelivery).
 */
export function deliverySeconds(fujiBlockTs: bigint, l1BlockTs: bigint): number | null {
  const d = l1BlockTs - fujiBlockTs;
  return d >= 0n && d <= 86_400n ? Number(d) : null;
}

type Reader = Pick<PublicClient, "getTransactionReceipt" | "getBlock">;

async function blockTimestamp(c: Reader, hash: Hex): Promise<bigint> {
  const r = await c.getTransactionReceipt({ hash });
  return (await c.getBlock({ blockNumber: r.blockNumber })).timestamp;
}

export async function readDeliverySeconds(fuji: Reader, l1: Reader, fujiTx: Hex, l1Tx: Hex): Promise<number | null> {
  const [a, b] = await Promise.all([blockTimestamp(fuji, fujiTx), blockTimestamp(l1, l1Tx)]);
  return deliverySeconds(a, b);
}

export const deliveryText = (s: number) => (s === 0 ? "within the same second" : `${s} second${s === 1 ? "" : "s"}`);
