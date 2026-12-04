// Cross-language vectors for the one-way bridge: the values Solidity wrote
// (contracts/test/OneWayVectors.fork.t.sol, against the real Fuji USDC) must be reproduced here.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hashStruct, hashTypedData, keccak256, toBytes, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { FUJI_USDC, L1_BLOCKCHAIN_ID } from "@/config/contracts";
import { domainSeparatorOf } from "./domain";
import {
  ONEWAY_PAY_TAG,
  buildAuthorization,
  nonceFor,
  onewayPayNonce,
  payeeOf,
  receiveWithAuthorizationTypes,
  typedData,
  usdcDomain,
  type PayTarget,
} from "./pay";

type Vectors = {
  inputs: {
    payTag: string;
    invoiceId: number;
    seller: Address;
    amountUsdc6: number;
    salt: Hex;
    l1BlockchainId: Hex;
    ulakMinter: Address;
    invoiceBook: Address;
    gateway: Address;
    buyer: Address;
    validAfter: number;
    validBefore: number;
  };
  nonce: Hex;
  domainSeparator: Hex;
  structHash: Hex;
  digest: Hex;
  signature: Hex;
  testBuyerKeySeed: string;
};

const v: Vectors = JSON.parse(
  readFileSync(path.resolve(__dirname, "../../../contracts/test/vectors/oneway-vectors.json"), "utf8"),
);
const i = v.inputs;
const target: PayTarget = { mode: "oneway", l1BlockchainId: i.l1BlockchainId, invoiceBook: i.invoiceBook, gateway: i.gateway, ulakMinter: i.ulakMinter };
const nonce = nonceFor(target, { invoiceId: BigInt(i.invoiceId), seller: i.seller, amountUsdc6: BigInt(i.amountUsdc6), salt: i.salt });
const domain = usdcDomain("USD Coin", "2", FUJI_USDC);
const message = {
  from: i.buyer,
  to: payeeOf(target),
  value: BigInt(i.amountUsdc6),
  validAfter: BigInt(i.validAfter),
  validBefore: BigInt(i.validBefore),
  nonce,
};

describe("oneway pay vectors (Solidity == TypeScript)", () => {
  it("ONEWAY_PAY_TAG and the L1 id", () => {
    expect(ONEWAY_PAY_TAG).toBe(keccak256(toBytes(i.payTag)));
    expect(i.l1BlockchainId).toBe(L1_BLOCKCHAIN_ID);
  });

  it("nonce (nonceFor and onewayPayNonce agree)", () => {
    expect(nonce).toBe(v.nonce);
    expect(
      onewayPayNonce({ invoiceId: BigInt(i.invoiceId), seller: i.seller, amountUsdc6: BigInt(i.amountUsdc6), salt: i.salt, l1BlockchainId: i.l1BlockchainId, ulakMinter: i.ulakMinter, invoiceBook: i.invoiceBook, gateway: i.gateway }),
    ).toBe(v.nonce);
  });

  it("payee is the gateway", () => {
    expect(payeeOf(target)).toBe(i.gateway);
    expect(buildAuthorization({ buyer: i.buyer, payee: payeeOf(target), amountUsdc6: 1n, nonce, nowSeconds: 0n }).to).toBe(i.gateway);
  });

  it("domain separator, struct hash, digest", () => {
    expect(domainSeparatorOf(domain)).toBe(v.domainSeparator);
    expect(hashStruct({ data: message, primaryType: "ReceiveWithAuthorization", types: receiveWithAuthorizationTypes })).toBe(v.structHash);
    expect(hashTypedData(typedData(domain, message))).toBe(v.digest);
  });

  it("signature from the public test key", async () => {
    const account = privateKeyToAccount(keccak256(toBytes(v.testBuyerKeySeed)));
    expect(account.address).toBe(i.buyer);
    expect(await account.signTypedData(typedData(domain, message))).toBe(v.signature);
  });
});
