"use client";
// A viem wallet client straight from the connector's EIP-1193 provider, after making sure the
// wallet is on the right chain. Going through the provider avoids racing wagmi's chain state
// right after a switch.
import { createWalletClient, custom, getAddress, type WalletClient } from "viem";
import type { Connector } from "wagmi";
import { FUJI_CHAIN_ID, fuji, ulakL1 } from "@/config/chains";
import { ensureChain, type Eip1193 } from "./chain-switch";

export async function walletOn(connector: Connector, chainId: number): Promise<WalletClient & { account: { address: `0x${string}` } }> {
  const provider = (await connector.getProvider()) as Eip1193;
  await ensureChain(provider, chainId);
  const [first] = (await provider.request({ method: "eth_accounts" })) as string[];
  if (!first) throw new Error("The wallet is not connected.");
  return createWalletClient({
    account: getAddress(first),
    chain: chainId === FUJI_CHAIN_ID ? fuji : ulakL1,
    transport: custom(provider),
  }) as WalletClient & { account: { address: `0x${string}` } };
}
