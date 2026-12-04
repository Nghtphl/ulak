// Picks the bridge adapter from config. Adding a bridge or an L1 = a new adapter + a case here.
import { TELEPORTER_MESSENGER, payTarget } from "@/config/contracts";
import { payeeOf } from "../pay";
import { publicEnv } from "@/config/env";
import { l1Client } from "../clients";
import { createIcttAdapter } from "./ictt";
import { createOnewayAdapter } from "./oneway";
import type { BridgeAdapter } from "./types";

export type BridgeStatus = { ok: true; bridge: BridgeAdapter } | { ok: false; reason: string };

export function getBridge(): BridgeStatus {
  if (!l1Client) return { ok: false, reason: "The Ulak L1 RPC is not configured (NEXT_PUBLIC_L1_RPC_URL)." };
  const t = payTarget();
  if (!t.ok) return t;
  const common = {
    l1Client,
    teleporter: TELEPORTER_MESSENGER,
    l1BlockchainId: t.target.l1BlockchainId,
    invoiceBook: t.target.invoiceBook,
    payee: payeeOf(t.target),
    defaultFromBlock: publicEnv.invoiceBookDeployBlock,
    chunk: publicEnv.l1LogsChunk,
  };
  switch (t.target.mode) {
    case "oneway":
      return { ok: true, bridge: createOnewayAdapter(common) };
    case "ictt":
      return { ok: true, bridge: createIcttAdapter({ ...common, nativeTokenRemote: t.target.nativeTokenRemote, refundsDeliverable: true }) };
  }
}
