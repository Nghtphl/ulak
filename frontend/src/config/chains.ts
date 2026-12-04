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
 * Explorer links. Snowtrace paths are the standard ones.
 *
 * Builder Hub explorer, checked 2026-12-04 in ava-labs/builders-hub
 * app/(home)/explorer/[network]/[chain]/{tx/[txHash],address/[address]}: the sub-paths exist.
 * But chain 362699 is not in constants/l1-chains.json, so the page treats it as a custom chain and
 * reads it from the visitor's own Builder Console list (localStorage); any other visitor sees
 * "Chain Not Found". These links only work for someone who added the L1 in Builder Console.
 */
export const explorer = {
  fuji: {
    tx: (hash: string) => `https://testnet.snowtrace.io/tx/${hash}`,
    address: (a: string) => `https://testnet.snowtrace.io/address/${a}`,
  },
  l1: {
    home: "https://build.avax.network/explorer/fuji/362699",
    // paths verified; resolves only for visitors who added the L1 in Builder Console (see above)
    tx: (hash: string) => `https://build.avax.network/explorer/fuji/362699/tx/${hash}`,
    address: (a: string) => `https://build.avax.network/explorer/fuji/362699/address/${a}`,
  },
} as const;
