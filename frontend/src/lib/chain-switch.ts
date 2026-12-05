// Network switching for injected wallets (MetaMask, Core): switch, and add the chain if the
// wallet does not know it (EIP-3085 / EIP-3326).
import { numberToHex } from "viem";
import { FUJI_CHAIN_ID, L1_CHAIN_ID, fuji, ulakL1 } from "@/config/chains";
import { isUserRejection } from "./errors";

export type Eip1193 = { request(args: { method: string; params?: unknown }): Promise<unknown> };

export class ChainUnavailableError extends Error {}

/** The user declined to switch (or add) the network. Not a refused signature: nothing was asked to be signed yet (F-008). */
export class NetworkSwitchRejectedError extends Error {
  constructor(chainId: number) {
    super(`You did not switch your wallet to ${chainId === FUJI_CHAIN_ID ? "Avalanche Fuji" : "Ulak L1"}, so nothing was signed or sent. Switch the network and try again.`);
    this.name = "NetworkSwitchRejectedError";
  }
}

/** wallet_addEthereumChain parameters, or null if the chain cannot be added (no RPC URL). */
export function addChainParams(chainId: number) {
  const chain = chainId === FUJI_CHAIN_ID ? fuji : chainId === L1_CHAIN_ID ? ulakL1 : undefined;
  if (!chain) throw new ChainUnavailableError(`Unknown chain ${chainId}`);
  const rpcUrls = [...chain.rpcUrls.default.http];
  if (rpcUrls.length === 0) return null;
  return {
    chainId: numberToHex(chain.id),
    chainName: chain.name,
    // Ulak L1: native token is USDC with 18 decimals (NativeTokenRemote scales 6 -> 18).
    nativeCurrency: chain.nativeCurrency,
    rpcUrls,
    blockExplorerUrls: [chain.blockExplorers.default.url],
  };
}

/** 4902 = chain not added. Some wallets wrap it (data.originalError, cause). */
export function isUnknownChainError(err: unknown): boolean {
  const seen = new Set<unknown>();
  const walk = (e: unknown): boolean => {
    if (!e || typeof e !== "object" || seen.has(e)) return false;
    seen.add(e);
    const o = e as { code?: unknown; data?: { originalError?: unknown }; cause?: unknown };
    if (o.code === 4902) return true;
    return walk(o.data?.originalError) || walk(o.cause);
  };
  return walk(err);
}

/** Make the wallet's active chain `chainId`, adding it first if needed. */
export async function ensureChain(provider: Eip1193, chainId: number): Promise<void> {
  try {
    await switchChain(provider, chainId);
  } catch (err) {
    throw isUserRejection(err) ? new NetworkSwitchRejectedError(chainId) : err;
  }
}

async function switchChain(provider: Eip1193, chainId: number): Promise<void> {
  const current = Number(await provider.request({ method: "eth_chainId" }));
  if (current === chainId) return;
  const hex = numberToHex(chainId);
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
  } catch (err) {
    if (!isUnknownChainError(err)) throw err;
    const params = addChainParams(chainId);
    if (!params)
      throw new ChainUnavailableError(
        "The Ulak L1 RPC URL is not configured (NEXT_PUBLIC_L1_RPC_URL), so it cannot be added to the wallet.",
      );
    await provider.request({ method: "wallet_addEthereumChain", params: [params] });
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
  }
  const after = Number(await provider.request({ method: "eth_chainId" }));
  if (after !== chainId) throw new ChainUnavailableError(`The wallet is still on chain ${after}.`);
}
