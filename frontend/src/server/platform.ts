// Server-only wiring for /api/pay. PLATFORM_PRIVATE_KEY is read here and nowhere else; it is not
// NEXT_PUBLIC_, and "server-only" makes the build fail if a client component imports this file.
import "server-only";
import { createPublicClient, createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { fuji, ulakL1 } from "@/config/chains";
import { FUJI_USDC, L1_BLOCKCHAIN_ID, contracts } from "@/config/contracts";
import { publicEnv } from "@/config/env";
import { createMutex } from "./mutex";
import type { PayDeps } from "./pay";

export type PlatformStatus = { ok: true; deps: PayDeps } | { ok: false; reason: string };

let cached: PlatformStatus | undefined;
const serialize = createMutex();

export function platform(): PlatformStatus {
  if (cached) return cached;
  const key = process.env.PLATFORM_PRIVATE_KEY;
  const { payRouter, invoiceBook, nativeTokenRemote, kycGate } = contracts;
  const l1Url = process.env.L1_RPC_URL || publicEnv.l1RpcUrl;
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) return (cached = { ok: false, reason: "Payments are not configured on this server." });
  if (!payRouter || !invoiceBook || !nativeTokenRemote || !kycGate) return (cached = { ok: false, reason: "Not deployed yet: contract addresses are missing." });
  if (!l1Url) return (cached = { ok: false, reason: "The Ulak L1 RPC is not configured." });

  const account = privateKeyToAccount(key as Hex);
  const fujiUrl = process.env.FUJI_RPC_URL || publicEnv.fujiRpcUrl;
  const fujiPublic = createPublicClient({ chain: fuji, transport: http(fujiUrl) });
  const wallet = createWalletClient({ account, chain: fuji, transport: http(fujiUrl) });
  const l1 = createPublicClient({ chain: ulakL1, transport: http(l1Url) });

  cached = {
    ok: true,
    deps: {
      config: { payRouter, invoiceBook, nativeTokenRemote, kycGate, l1BlockchainId: L1_BLOCKCHAIN_ID, usdc: FUJI_USDC },
      nowSeconds: () => BigInt(Math.floor(Date.now() / 1000)),
      fuji: fujiPublic,
      l1,
      account: account.address,
      send: (request) => serialize(() => wallet.writeContract(request as Parameters<typeof wallet.writeContract>[0])),
    },
  };
  return cached;
}
