import { describe, expect, it } from "vitest";
import type { Hex } from "viem";
import { FUJI_USDC } from "@/config/contracts";
import { readUsdcDomain } from "./domain";

const FUJI_SEPARATOR: Hex = "0xfe9fa105a0e9629446730e544caa6b8d05d8d4fc93451750dc50e2ddd6d374b3";

function fakeClient(values: Record<string, unknown>) {
  return {
    readContract: async ({ functionName }: { functionName: string }) => values[functionName],
  } as never;
}

describe("readUsdcDomain", () => {
  it("returns the domain when it rebuilds the token's separator", async () => {
    const d = await readUsdcDomain(
      fakeClient({ name: "USD Coin", version: "2", DOMAIN_SEPARATOR: FUJI_SEPARATOR }),
      FUJI_USDC,
    );
    expect(d).toEqual({ name: "USD Coin", version: "2", chainId: 43113, verifyingContract: FUJI_USDC });
  });

  it("throws on mismatch (wrong version or wrong chain)", async () => {
    await expect(
      readUsdcDomain(fakeClient({ name: "USD Coin", version: "3", DOMAIN_SEPARATOR: FUJI_SEPARATOR }), FUJI_USDC),
    ).rejects.toThrow(/mismatch/);
  });
});
