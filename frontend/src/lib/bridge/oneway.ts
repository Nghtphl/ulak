// One-way adapter (live): UlakGateway on Fuji locks the USDC and sends a Teleporter message;
// UlakMinter on the L1 mints the same amount (nativeMinter) and pays InvoiceBook in the same call.
// Nothing travels back to C-Chain, so refunds stay queued on the L1.
import { createTeleporterAdapter, type TeleporterAdapterConfig } from "./teleporter";
import type { BridgeAdapter } from "./types";

export type OnewayConfig = Omit<TeleporterAdapterConfig, "nativeTokenRemote" | "refundsDeliverable">;

export function createOnewayAdapter(c: OnewayConfig): BridgeAdapter {
  return createTeleporterAdapter("oneway", { ...c, refundsDeliverable: false });
}
