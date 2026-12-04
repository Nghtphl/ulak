// Picks the bridge adapter from config. Adding a bridge or an L1 = a new adapter + a case here.
import { L1_BLOCKCHAIN_ID, TELEPORTER_MESSENGER, contracts } from "@/config/contracts";
import { publicEnv } from "@/config/env";
import { l1Client } from "../clients";
import { createIcttAdapter } from "./ictt";
import type { BridgeAdapter } from "./types";

export type BridgeStatus = { ok: true; bridge: BridgeAdapter } | { ok: false; reason: string };

export function getBridge(): BridgeStatus {
  if (!l1Client) return { ok: false, reason: "The Ulak L1 RPC is not configured (NEXT_PUBLIC_L1_RPC_URL)." };
  const { invoiceBook, nativeTokenRemote, payRouter } = contracts;
  if (!invoiceBook || !nativeTokenRemote || !payRouter)
    return { ok: false, reason: "Not deployed yet: InvoiceBook, NativeTokenRemote or PayRouter address is missing." };
  switch (publicEnv.bridgeMode) {
    case "ictt":
    case "oneway":
      // Same payment path; oneway only means refunds are not relayed back to C-Chain.
      return {
        ok: true,
        bridge: createIcttAdapter({
          l1Client,
          teleporter: TELEPORTER_MESSENGER,
          l1BlockchainId: L1_BLOCKCHAIN_ID,
          invoiceBook,
          nativeTokenRemote,
          defaultFromBlock: publicEnv.invoiceBookDeployBlock,
          chunk: publicEnv.l1LogsChunk,
          refundsDeliverable: publicEnv.bridgeMode === "ictt",
        }),
      };
  }
}
