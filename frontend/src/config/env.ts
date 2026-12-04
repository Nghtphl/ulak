// Public configuration. NEXT_PUBLIC_* values are inlined at build time, so each one is read with a
// literal `process.env.NEXT_PUBLIC_…` (Next.js cannot inline dynamic lookups).
import { getAddress, isAddress, type Address } from "viem";

function optionalAddress(value: string | undefined): Address | undefined {
  if (!value) return undefined;
  if (!isAddress(value)) throw new Error(`Invalid address in env: ${value}`);
  const a = getAddress(value);
  return a === "0x0000000000000000000000000000000000000000" ? undefined : a;
}

function optionalBigint(value: string | undefined, fallback: bigint): bigint {
  if (!value) return fallback;
  if (!/^\d+$/.test(value)) throw new Error(`Invalid integer in env: ${value}`);
  return BigInt(value);
}

/**
 * ictt: PayRouter + ICTT; payments go Fuji -> L1 and refunds come back L1 -> Fuji. Needs an L1 -> C
 *   relayer, which cannot run against this L1 today (README §13).
 * oneway (live): UlakGateway locks the USDC on Fuji, UlakMinter mints it on the L1. Only Fuji -> L1
 *   is relayed, so refunds stay queued on the L1 until the C-Chain exit opens.
 */
export type BridgeMode = "ictt" | "oneway";

function bridgeMode(value: string | undefined): BridgeMode {
  const mode = value || "ictt";
  if (mode !== "ictt" && mode !== "oneway")
    throw new Error(`Unsupported NEXT_PUBLIC_BRIDGE_MODE: ${mode}`);
  return mode;
}

export const publicEnv = {
  fujiRpcUrl:
    process.env.NEXT_PUBLIC_FUJI_RPC_URL ?? "https://api.avax-test.network/ext/bc/C/rpc",
  l1RpcUrl: process.env.NEXT_PUBLIC_L1_RPC_URL ?? "",
  bridgeMode: bridgeMode(process.env.NEXT_PUBLIC_BRIDGE_MODE),
  kycGate: optionalAddress(process.env.NEXT_PUBLIC_KYC_GATE),
  invoiceBook: optionalAddress(process.env.NEXT_PUBLIC_INVOICE_BOOK),
  /** First L1 block to scan for InvoiceBook events (its deploy block). */
  invoiceBookDeployBlock: optionalBigint(process.env.NEXT_PUBLIC_INVOICE_BOOK_DEPLOY_BLOCK, 0n),
  payRouter: optionalAddress(process.env.NEXT_PUBLIC_PAY_ROUTER),
  tokenHome: optionalAddress(process.env.NEXT_PUBLIC_TOKEN_HOME),
  nativeTokenRemote: optionalAddress(process.env.NEXT_PUBLIC_NATIVE_TOKEN_REMOTE),
  ulakGateway: optionalAddress(process.env.NEXT_PUBLIC_ULAK_GATEWAY),
  ulakMinter: optionalAddress(process.env.NEXT_PUBLIC_ULAK_MINTER),
  /**
   * Blocks per eth_getLogs request on the L1. subnet-evm's api-max-blocks-per-request defaults to 0
   * (no limit, Avalanche MCP docs_fetch /docs/nodes/chain-configs/avalanche-l1s/subnet-evm), but the
   * managed node's own setting is unknown and the chain was too short to measure (head 6 on
   * 2026-12-04), so stay at a conservative chunk.
   */
  l1LogsChunk: optionalBigint(process.env.NEXT_PUBLIC_L1_LOGS_CHUNK, 2000n),
} as const;
