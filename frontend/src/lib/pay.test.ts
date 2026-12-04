// Cross-language vectors: the values Solidity wrote (contracts/test/PayVectors.fork.t.sol) must be
// reproduced exactly here.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hashDomain, hashStruct, hashTypedData, keccak256, toBytes, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  PAY_TAG,
  buildAuthorization,
  payNonce,
  randomSalt,
  receiveWithAuthorizationTypes,
  typedData,
  usdcDomain,
} from "./pay";

type Vectors = {
  inputs: {
    payTag: string;
    invoiceId: number;
    seller: Address;
    amountUsdc6: number;
    salt: Hex;
    l1BlockchainId: Hex;
    nativeTokenRemote: Address;
    invoiceBook: Address;
    payRouter: Address;
    buyer: Address;
    validAfter: number;
    validBefore: number;
  };
  domain: { name: string; version: string; chainId: number; verifyingContract: Address };
  nonce: Hex;
  domainSeparator: Hex;
  structHash: Hex;
  digest: Hex;
  signature: Hex;
  testBuyerKeySeed: string;
};

const v: Vectors = JSON.parse(
  readFileSync(path.resolve(__dirname, "../../../contracts/test/vectors/pay-vectors.json"), "utf8"),
);
const i = v.inputs;

const nonce = payNonce({
  invoiceId: BigInt(i.invoiceId),
  seller: i.seller,
  amountUsdc6: BigInt(i.amountUsdc6),
  salt: i.salt,
  l1BlockchainId: i.l1BlockchainId,
  nativeTokenRemote: i.nativeTokenRemote,
  invoiceBook: i.invoiceBook,
  payRouter: i.payRouter,
});
const domain = usdcDomain(v.domain.name, v.domain.version, v.domain.verifyingContract);
const message = {
  from: i.buyer,
  to: i.payRouter,
  value: BigInt(i.amountUsdc6),
  validAfter: BigInt(i.validAfter),
  validBefore: BigInt(i.validBefore),
  nonce,
};

describe("pay vectors (Solidity == TypeScript)", () => {
  it("PAY_TAG", () => {
    expect(PAY_TAG).toBe(keccak256(toBytes(i.payTag)));
  });

  it("payNonce", () => {
    expect(nonce).toBe(v.nonce);
  });

  it("domain separator", () => {
    expect(domain.chainId).toBe(v.domain.chainId);
    expect(
      hashDomain({
        domain,
        types: {
          EIP712Domain: [
            { name: "name", type: "string" },
            { name: "version", type: "string" },
            { name: "chainId", type: "uint256" },
            { name: "verifyingContract", type: "address" },
          ],
        },
      }),
    ).toBe(v.domainSeparator);
  });

  it("struct hash", () => {
    expect(
      hashStruct({
        data: message,
        primaryType: "ReceiveWithAuthorization",
        types: receiveWithAuthorizationTypes,
      }),
    ).toBe(v.structHash);
  });

  it("digest", () => {
    expect(hashTypedData(typedData(domain, message))).toBe(v.digest);
  });

  it("signature from the public test key", async () => {
    const account = privateKeyToAccount(keccak256(toBytes(v.testBuyerKeySeed)));
    expect(account.address).toBe(i.buyer);
    expect(await account.signTypedData(typedData(domain, message))).toBe(v.signature);
  });
});

describe("authorization builder", () => {
  it("validAfter 0 and validBefore now + 1h", () => {
    const a = buildAuthorization({
      buyer: i.buyer,
      payRouter: i.payRouter,
      amountUsdc6: 1n,
      nonce,
      nowSeconds: 1_000n,
    });
    expect(a.validAfter).toBe(0n);
    expect(a.validBefore).toBe(4_600n);
  });

  it("random salt is 32 bytes and changes", () => {
    const a = randomSalt();
    expect(a).toMatch(/^0x[0-9a-f]{64}$/);
    expect(randomSalt()).not.toBe(a);
  });
});
