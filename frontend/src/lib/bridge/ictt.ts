// ICTT adapter: PayRouter on Fuji -> ERC20TokenHome -> Teleporter -> NativeTokenRemote -> InvoiceBook.
import type { Address } from "viem";
import { createTeleporterAdapter, type TeleporterAdapterConfig } from "./teleporter";
import type { BridgeAdapter } from "./types";

export type IcttConfig = TeleporterAdapterConfig & { nativeTokenRemote: Address };

export function createIcttAdapter(c: IcttConfig): BridgeAdapter {
  return createTeleporterAdapter("ictt", c);
}
