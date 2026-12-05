import { BaseError, TransactionReceiptNotFoundError, type Hex, type PublicClient, type TransactionReceipt } from "viem";

/**
 * The receipt of a tx, or null only when the node says it has none. Any other failure (429, busy,
 * timeout) is thrown: "no receipt" must never stand in for "could not ask" (son_rotus F-006).
 */
export async function readReceipt(client: Pick<PublicClient, "getTransactionReceipt">, hash: Hex): Promise<TransactionReceipt | null> {
  try {
    return await client.getTransactionReceipt({ hash });
  } catch (err) {
    if (err instanceof BaseError && err.walk((e) => e instanceof TransactionReceiptNotFoundError)) return null;
    throw err;
  }
}
