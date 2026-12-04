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
    default: { name: "Builder Hub Explorer", url: "https://build.avax.network/explorer/fuji/362699" /* see BUILDER_HUB_L1 */ },
  },
  testnet: true,
});

/**
 * Explorer links. Snowtrace paths are the standard ones.
 *
 * Ulak L1: the Builder Hub explorer (ava-labs/builders-hub, checked 2026-12-04) shows "Chain Not
 * Found" for chain 362699 unless the visitor added the L1 in their own Builder Console: the chain
 * is not in constants/l1-chains.json, Glacier does not know it, and even a listed chain that is not
 * indexed renders "Not indexed" instead of its tx pages. So L1 tx links go to our own page
 * (/l1/tx/[hash]), which reads the receipt straight from the L1 RPC; Builder Hub stays a secondary
 * link. L1 addresses are shown with a copy button instead of a link.
 */
export const BUILDER_HUB_L1 = "https://build.avax.network/explorer/fuji/362699";

export const explorer = {
  fuji: {
    tx: (hash: string) => `https://testnet.snowtrace.io/tx/${hash}`,
    address: (a: string) => `https://testnet.snowtrace.io/address/${a}`,
  },
  l1: {
    /** In-app page, works for every visitor. */
    tx: (hash: string) => `/l1/tx/${hash}`,
    /** Works only for visitors who added Ulak L1 in Builder Console. */
    builderHubTx: (hash: string) => `${BUILDER_HUB_L1}/tx/${hash}`,
    builderHubAddress: (a: string) => `${BUILDER_HUB_L1}/address/${a}`,
  },
} as const;
