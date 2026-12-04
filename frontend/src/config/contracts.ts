import type { Address, Hex } from "viem";
import { publicEnv } from "./env";

/** Circle USDC on Fuji (FiatToken v2.2, EIP-3009). */
export const FUJI_USDC: Address = "0x5425890298aed601595a70AB815c96711a31Bc65";
/** Ulak L1 blockchain ID (bytes32), part of every payment nonce. */
export const L1_BLOCKCHAIN_ID: Hex =
  "0x15bae24fa3f828b4b5ebe4f98692bd0d5117b2f5a8c55e198a27f44fb24523c3";
/** TeleporterMessenger v1, same address on Fuji and the L1. */
export const TELEPORTER_MESSENGER: Address = "0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf";
export const TX_ALLOW_LIST: Address = "0x0200000000000000000000000000000000000002";

export const MIN_PAYMENT_USDC6 = 10_000n; // PayRouter.MIN_PAYMENT_USDC6 / InvoiceBook.MIN_INVOICE_USDC6
export const MAX_PAYMENT_USDC6 = 10_000_000_000n; // 10,000 USDC, the API's sanity cap

export const contracts = {
  kycGate: publicEnv.kycGate,
  invoiceBook: publicEnv.invoiceBook,
  payRouter: publicEnv.payRouter,
  tokenHome: publicEnv.tokenHome,
  nativeTokenRemote: publicEnv.nativeTokenRemote,
} as const;

export type ContractName = keyof typeof contracts;

/** Names of the contracts that are not deployed (no address configured). */
export function missingContracts(...names: ContractName[]): ContractName[] {
  return names.filter((n) => !contracts[n]);
}
