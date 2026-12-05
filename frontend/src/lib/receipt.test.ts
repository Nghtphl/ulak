import { describe, expect, it } from "vitest";
import { HttpRequestError, TransactionReceiptNotFoundError, type Hex } from "viem";
import { readReceipt } from "./receipt";

const H = ("0x" + "11".repeat(32)) as Hex;

describe("readReceipt (F-006)", () => {
  it("null when the node has no receipt", async () => {
    const c = { getTransactionReceipt: async () => { throw new TransactionReceiptNotFoundError({ hash: H }); } };
    expect(await readReceipt(c as never, H)).toBeNull();
  });
  it("throws when the node could not be asked (429, timeout, ...)", async () => {
    const c = { getTransactionReceipt: async () => { throw new HttpRequestError({ url: "https://x", status: 429 }); } };
    await expect(readReceipt(c as never, H)).rejects.toThrow();
  });
  it("returns the receipt", async () => {
    const r = { status: "success" };
    expect(await readReceipt({ getTransactionReceipt: async () => r } as never, H)).toBe(r);
  });
});
