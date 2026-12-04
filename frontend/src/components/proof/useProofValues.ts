"use client";
import { useQuery } from "@tanstack/react-query";
import { parseAbi } from "viem";
import { explorer } from "@/config/chains";
import { contracts } from "@/config/contracts";
import { publicEnv } from "@/config/env";
import { NATIVE_PER_USDC6 } from "@/lib/amount";
import { fujiClient, l1Client } from "@/lib/clients";
import { getBacking } from "@/lib/data";
import type { ProofValue, ProofValues } from "./proof";

/** subnet-evm rewardManager precompile: fees go to this address (the Ulak treasury). */
const REWARD_MANAGER = "0x0200000000000000000000000000000000000004" as const;
const rewardManagerAbi = parseAbi(["function currentRewardAddress() view returns (address)"]);

/** Wei (18 decimals) to USDC6, rounded up, so supply is never understated. */
const ceilUsdc6 = (wei: bigint) => (wei + NATIVE_PER_USDC6 - 1n) / NATIVE_PER_USDC6;

/**
 * Live proof of backing (one-way bridge): locked = UlakGateway.totalLockedUsdc6 on Fuji, supply =
 * spendable L1 native supply (lib/data getBacking, same formula as deploy.sh ow-collateral),
 * treasury = balance of the rewardManager's reward address. Refreshes every 30 s.
 */
export function useProofValues(): ProofValues {
  const { ulakGateway, ulakMinter } = contracts;
  const ready = !!ulakGateway && !!ulakMinter && !!l1Client;
  const backing = useQuery({
    queryKey: ["backing"],
    queryFn: async () => {
      const [b, block] = await Promise.all([
        getBacking(fujiClient, l1Client!, { gateway: ulakGateway!, minter: ulakMinter! }, publicEnv.l1LogsChunk),
        l1Client!.getBlockNumber(),
      ]);
      return { ...b, block };
    },
    enabled: ready,
    refetchInterval: 60_000,
    staleTime: 60_000,
  });
  const treasury = useQuery({
    queryKey: ["treasury"],
    queryFn: async () => {
      const address = await l1Client!.readContract({ address: REWARD_MANAGER, abi: rewardManagerAbi, functionName: "currentRewardAddress" });
      const [wei, block] = await Promise.all([l1Client!.getBalance({ address }), l1Client!.getBlockNumber()]);
      return { address, wei, block };
    },
    enabled: !!l1Client,
    refetchInterval: 60_000,
    staleTime: 60_000,
  });

  const notReady: ProofValue = { status: "missing", reason: "Not deployed in this build." };
  const locked: ProofValue = !ready
    ? notReady
    : backing.isPending
      ? { status: "loading" }
      : backing.isError
        ? { status: "error" }
        : { status: "ok", usdc6: backing.data.lockedUsdc6, href: explorer.fuji.address(ulakGateway!) };
  const supply: ProofValue = !ready
    ? notReady
    : backing.isPending
      ? { status: "loading" }
      : backing.isError
        ? { status: "error" }
        : { status: "ok", usdc6: ceilUsdc6(backing.data.supplyWei), block: backing.data.block };
  const fees: ProofValue = !l1Client
    ? notReady
    : treasury.isPending
      ? { status: "loading" }
      : treasury.isError
        ? { status: "error" }
        : { status: "ok", usdc6: treasury.data.wei / NATIVE_PER_USDC6, block: treasury.data.block };
  return { locked, supply, treasury: fees };
}
