import { describe, expect, it } from "vitest";
import { deliverySeconds, deliveryText, readDeliverySeconds } from "./delivery-time";

describe("deliverySeconds", () => {
  it("is the difference of the two block timestamps", () => {
    expect(deliverySeconds(1_000n, 1_004n)).toBe(4);
    expect(deliverySeconds(1_000n, 1_000n)).toBe(0);
  });
  it("refuses an impossible or stale figure", () => {
    expect(deliverySeconds(1_004n, 1_000n)).toBeNull();
    expect(deliverySeconds(0n, 90_000n)).toBeNull();
  });
  it("reads both chains' blocks", async () => {
    const mk = (ts: bigint) => ({ getTransactionReceipt: async () => ({ blockNumber: 7n }), getBlock: async () => ({ timestamp: ts }) }) as never;
    expect(await readDeliverySeconds(mk(100n), mk(103n), "0x01", "0x02")).toBe(3);
  });
  it("words", () => {
    expect(deliveryText(1)).toBe("1 second");
    expect(deliveryText(4)).toBe("4 seconds");
    expect(deliveryText(0)).toBe("within the same second");
  });
});
