// Payment signing helpers. Must match contracts/src/PayRouter.sol byte for byte; checked against
// contracts/test/vectors/pay-vectors.json in pay.test.ts.
import {
  encodeAbiParameters,
  keccak256,
  toBytes,
  toHex,
  type Address,
  type Hex,
} from "viem";

export const PAY_TAG = keccak256(toBytes("Ulak.Pay.v1"));
export const FUJI_CHAIN_ID = 43113;
/** Signatures are valid for one hour. */
export const SIGNATURE_TTL_SECONDS = 3600n;

export type NonceInput = {
  invoiceId: bigint;
  seller: Address;
  amountUsdc6: bigint;
  salt: Hex;
  l1BlockchainId: Hex;
  nativeTokenRemote: Address;
  invoiceBook: Address;
  payRouter: Address;
};

/** PayRouter.payNonce: keccak256(abi.encode(PAY_TAG, invoiceId, seller, amount, salt, L1, remote, book, router)). */
export function payNonce(i: NonceInput): Hex {
  return keccak256(
    encodeAbiParameters(
      [
        { type: "bytes32" },
        { type: "uint256" },
        { type: "address" },
        { type: "uint256" },
        { type: "bytes32" },
        { type: "bytes32" },
        { type: "address" },
        { type: "address" },
        { type: "address" },
      ],
      [
        PAY_TAG,
        i.invoiceId,
        i.seller,
        i.amountUsdc6,
        i.salt,
        i.l1BlockchainId,
        i.nativeTokenRemote,
        i.invoiceBook,
        i.payRouter,
      ],
    ),
  );
}

/** A fresh random 32-byte salt, one per payment (lets a buyer pay the same amount twice). */
export function randomSalt(): Hex {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return toHex(b);
}

export const receiveWithAuthorizationTypes = {
  ReceiveWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
} as const;

export type UsdcDomain = {
  name: string;
  version: string;
  chainId: number;
  verifyingContract: Address;
};

/** EIP-712 domain of the USDC token. name/version must come from the token itself. */
export function usdcDomain(name: string, version: string, usdc: Address): UsdcDomain {
  return { name, version, chainId: FUJI_CHAIN_ID, verifyingContract: usdc };
}

export type Authorization = {
  from: Address;
  to: Address;
  value: bigint;
  validAfter: bigint;
  validBefore: bigint;
  nonce: Hex;
};

/** The ReceiveWithAuthorization message for one payment: validAfter 0, validBefore now + 1h. */
export function buildAuthorization(args: {
  buyer: Address;
  payRouter: Address;
  amountUsdc6: bigint;
  nonce: Hex;
  nowSeconds: bigint;
}): Authorization {
  return {
    from: args.buyer,
    to: args.payRouter,
    value: args.amountUsdc6,
    // FiatToken requires now > validAfter (strict); 0 is always in the past.
    validAfter: 0n,
    // ...and now < validBefore (strict).
    validBefore: args.nowSeconds + SIGNATURE_TTL_SECONDS,
    nonce: args.nonce,
  };
}

export function typedData(domain: UsdcDomain, message: Authorization) {
  return {
    domain,
    types: receiveWithAuthorizationTypes,
    primaryType: "ReceiveWithAuthorization" as const,
    message,
  };
}
