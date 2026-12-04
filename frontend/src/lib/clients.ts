// Read-only clients, usable in the browser and on the server.
import { createPublicClient, http, type PublicClient, type Transport } from "viem";
import { fuji, ulakL1 } from "@/config/chains";
import { publicEnv } from "@/config/env";

export const fujiClient: PublicClient = createPublicClient({ chain: fuji, transport: http(publicEnv.fujiRpcUrl) });

/** Path of the cached read-only L1 proxy (app/api/l1/route.ts). */
export const L1_READ_PATH = "/api/l1";

/**
 * L1 reads. In the browser they go through our own /api/l1 (cached, retried on 429: the managed
 * node rate-limits a burst of about 20 requests per IP), batched into one HTTP request per tick.
 * On the server they go to the node directly. Transactions never use this: the wallet sends them,
 * with the chain's real RPC (ulakL1.rpcUrls).
 */
export function l1Transport(): Transport {
  return typeof window === "undefined"
    ? http(publicEnv.l1RpcUrl)
    : // The proxy may wait for the node (pacing, backoff on 429), so allow more than viem's 10 s.
      http(`${window.location.origin}${L1_READ_PATH}`, { batch: { batchSize: 20, wait: 16 }, timeout: 20_000 });
}

/** null when NEXT_PUBLIC_L1_RPC_URL is not set: L1 views show "not configured". */
export const l1Client: PublicClient | null = publicEnv.l1RpcUrl ? createPublicClient({ chain: ulakL1, transport: l1Transport() }) : null;
