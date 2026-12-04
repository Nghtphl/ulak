// wagmi config: injected wallets only (MetaMask, Core, any EIP-6963 wallet). No WalletConnect.
import { createConfig, http } from "wagmi";
import { injected } from "wagmi/connectors/injected";
import { fuji, ulakL1 } from "@/config/chains";
import { publicEnv } from "@/config/env";

export const wagmiConfig = createConfig({
  chains: [fuji, ulakL1],
  connectors: [injected()],
  multiInjectedProviderDiscovery: true,
  transports: {
    [fuji.id]: http(publicEnv.fujiRpcUrl),
    // Without NEXT_PUBLIC_L1_RPC_URL the L1 parts of the UI are disabled (see l1Enabled).
    [ulakL1.id]: http(publicEnv.l1RpcUrl || undefined),
  },
  ssr: true,
});

export const l1Enabled = publicEnv.l1RpcUrl !== "";

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
