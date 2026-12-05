import { describe, expect, it } from "vitest";
import { type Hex, recoverTypedDataAddress, serializeCompactSignature, signatureToCompactSignature, parseSignature, size } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { normalizeSignature } from "./signature";

const account = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
const typed = {
  domain: { name: "USD Coin", version: "2", chainId: 43113, verifyingContract: "0x5425890298aed601595a70AB815c96711a31Bc65" },
  types: { ReceiveWithAuthorization: [ { name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" }, { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" } ] },
  primaryType: "ReceiveWithAuthorization",
  message: { from: account.address, to: "0x16A5dB1BAF6Bf30e6B242Bef6E4F35C5C11cEA74", value: 10_000n, validAfter: 0n, validBefore: 2_000_000_000n, nonce: `0x${"ab".repeat(32)}` },
} as const;

const vOf = (sig: Hex) => parseInt(sig.slice(-2), 16);
const recovers = async (sig: Hex) => (await recoverTypedDataAddress({ ...typed, signature: sig })) === account.address;

describe("normalizeSignature", async () => {
  const sig = await account.signTypedData(typed); // viem: 65 bytes, v = 27/28
  const yParity = vOf(sig) - 27;
  const withV = (v: number) => (sig.slice(0, -2) + v.toString(16).padStart(2, "0")) as Hex;

  it("keeps a 65-byte signature with v = 27/28 as it is", async () => {
    expect([27, 28]).toContain(vOf(sig));
    expect(normalizeSignature(sig)).toBe(sig);
    expect(normalizeSignature(withV(27 + (1 - yParity)))).toBe(withV(27 + (1 - yParity)));
  });

  it("turns v = 0/1 (yParity, as Core returns it) into 27/28", async () => {
    const zeroOne = withV(yParity);
    expect(vOf(zeroOne)).toBeLessThan(2);
    const out = normalizeSignature(zeroOne);
    expect(out).toBe(sig);
    expect(await recovers(out)).toBe(true);
  });

  it("expands a 64-byte EIP-2098 compact signature to 65 bytes with v = 27/28", async () => {
    const compact = serializeCompactSignature(signatureToCompactSignature(parseSignature(sig)));
    expect(size(compact)).toBe(64);
    const out = normalizeSignature(compact);
    expect(size(out)).toBe(65);
    expect(out).toBe(sig);
    expect(await recovers(out)).toBe(true);
  });

  it("works for both parities", async () => {
    for (const y of [0, 1]) expect(vOf(normalizeSignature(withV(y)))).toBe(27 + y);
  });

  it("leaves other lengths (contract signatures) untouched", () => {
    const long = `0x${"11".repeat(100)}` as Hex;
    expect(normalizeSignature(long)).toBe(long);
  });
});
