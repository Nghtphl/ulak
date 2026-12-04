// Read-only clients, usable in the browser and on the server.
import { createPublicClient, http, type PublicClient } from "viem";
import { fuji, ulakL1 } from "@/config/chains";
import { publicEnv } from "@/config/env";

export const fujiClient: PublicClient = createPublicClient({ chain: fuji, transport: http(publicEnv.fujiRpcUrl) });

/** null when NEXT_PUBLIC_L1_RPC_URL is not set: L1 views show "not configured". */
export const l1Client: PublicClient | null = publicEnv.l1RpcUrl
  ? createPublicClient({ chain: ulakL1, transport: http(publicEnv.l1RpcUrl) })
  : null;
