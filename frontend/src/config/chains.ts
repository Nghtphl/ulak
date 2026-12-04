import { defineChain } from "viem";
import { avalancheFuji } from "viem/chains";
import { publicEnv } from "./env";

export const FUJI_CHAIN_ID = 43113;
export const L1_CHAIN_ID = 362699;

export const fuji = {
  ...avalancheFuji,
  rpcUrls: { default: { http: [publicEnv.fujiRpcUrl] } },
  blockExplorers: { default: { name: "Snowtrace", url: "https://testnet.snowtrace.io" } },
} as const;

export const ulakL1 = defineChain({
  id: L1_CHAIN_ID,
  name: "Ulak L1",
  nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
  rpcUrls: { default: { http: publicEnv.l1RpcUrl ? [publicEnv.l1RpcUrl] : [] } },
  blockExplorers: {
    default: { name: "Builder Hub Explorer", url: "https://build.avax.network/explorer/fuji/362699" },
  },
  testnet: true,
});

/**
 * Explorer links. Snowtrace paths are the standard ones. The Builder Hub explorer base URL comes
 * from builders-hub lib/explorers.ts; its tx/address sub-paths are NOT verified yet, so they live
 * here in one place to fix once checked.
 */
export const explorer = {
  fuji: {
    tx: (hash: string) => `https://testnet.snowtrace.io/tx/${hash}`,
    address: (a: string) => `https://testnet.snowtrace.io/address/${a}`,
  },
  l1: {
    home: "https://build.avax.network/explorer/fuji/362699",
    // UNVERIFIED sub-paths
    tx: (hash: string) => `https://build.avax.network/explorer/fuji/362699/tx/${hash}`,
    address: (a: string) => `https://build.avax.network/explorer/fuji/362699/address/${a}`,
  },
} as const;
