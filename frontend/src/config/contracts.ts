import type { Address, Hex } from "viem";
import type { PayTarget } from "@/lib/pay";
import { publicEnv } from "./env";

/** Circle USDC on Fuji (FiatToken v2.2, EIP-3009). */
export const FUJI_USDC: Address = "0x5425890298aed601595a70AB815c96711a31Bc65";
/** Ulak L1 blockchain ID (bytes32), part of every payment nonce. */
export const L1_BLOCKCHAIN_ID: Hex =
  "0x15bae24fa3f828b4b5ebe4f98692bd0d5117b2f5a8c55e198a27f44fb24523c3";
/** TeleporterMessenger v1, same address on Fuji and the L1. */
export const TELEPORTER_MESSENGER: Address = "0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf";
export const TX_ALLOW_LIST: Address = "0x0200000000000000000000000000000000000002";
export const NATIVE_MINTER: Address = "0x0200000000000000000000000000000000000001";
/**
 * Sum of the Ulak L1 genesis alloc, from the genesisData of its P-Chain CreateChainTx
 * (platform.getTx Aa4ibAsZfzrEXtDa13xEYiF7PA4iAZd5ARb16jrjixTxGvjBk): 1,000,000 native, 18 decimals.
 * Fixed at genesis; everything after it is read live.
 */
export const L1_GENESIS_ALLOC_WEI = 1_000_000n * 10n ** 18n;

export const MIN_PAYMENT_USDC6 = 10_000n; // PayRouter / UlakGateway MIN_PAYMENT_USDC6, InvoiceBook.MIN_INVOICE_USDC6
export const MAX_PAYMENT_USDC6 = 10_000_000_000n; // 10,000 USDC, the API's sanity cap

export const contracts = {
  kycGate: publicEnv.kycGate,
  invoiceBook: publicEnv.invoiceBook,
  payRouter: publicEnv.payRouter,
  tokenHome: publicEnv.tokenHome,
  nativeTokenRemote: publicEnv.nativeTokenRemote,
  ulakGateway: publicEnv.ulakGateway,
  ulakMinter: publicEnv.ulakMinter,
} as const;

export type ContractName = keyof typeof contracts;

/** Names of the contracts that are not deployed (no address configured). */
export function missingContracts(...names: ContractName[]): ContractName[] {
  return names.filter((n) => !contracts[n]);
}

/** The payment target for the configured bridge mode, or the reason it is not available. */
export function payTarget(): { ok: true; target: PayTarget } | { ok: false; reason: string } {
  const { invoiceBook, payRouter, nativeTokenRemote, ulakGateway, ulakMinter } = contracts;
  if (publicEnv.bridgeMode === "oneway") {
    if (!invoiceBook || !ulakGateway || !ulakMinter)
      return { ok: false, reason: "Not deployed yet: InvoiceBook, UlakGateway or UlakMinter address is missing." };
    return { ok: true, target: { mode: "oneway", l1BlockchainId: L1_BLOCKCHAIN_ID, invoiceBook, gateway: ulakGateway, ulakMinter } };
  }
  if (!invoiceBook || !payRouter || !nativeTokenRemote)
    return { ok: false, reason: "Not deployed yet: InvoiceBook, NativeTokenRemote or PayRouter address is missing." };
  return { ok: true, target: { mode: "ictt", l1BlockchainId: L1_BLOCKCHAIN_ID, invoiceBook, payRouter, nativeTokenRemote } };
}
