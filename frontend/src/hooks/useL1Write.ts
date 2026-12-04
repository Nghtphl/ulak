"use client";
// L1 writes (createInvoice, cancelInvoice, withdraw, refund): simulate first and show a readable
// reason; "Send anyway" skips the simulation and shows the raw RPC error if the node refuses
// (e.g. the sender is not on the txAllowList).
import { useCallback, useState } from "react";
import type { Abi, Address, Hex, TransactionReceipt } from "viem";
import { useConnection } from "wagmi";
import { L1_CHAIN_ID, ulakL1 } from "@/config/chains";
import { l1Client } from "@/lib/clients";
import { rawError, readableError } from "@/lib/errors";
import { walletOn } from "@/lib/wallet-client";

export type L1Call = { address: Address; abi: Abi; functionName: string; args?: readonly unknown[] };

export type WriteState =
  | { kind: "idle" }
  | { kind: "working" }
  | { kind: "simFailed"; message: string; raw: string; call: L1Call }
  | { kind: "error"; message: string; raw: string }
  | { kind: "pending"; hash: Hex }
  | { kind: "success"; hash: Hex; receipt: TransactionReceipt }
  | { kind: "reverted"; hash: Hex };

/** Gas used when the simulation is skipped (estimateGas would fail the same way). */
const FORCED_GAS = 500_000n;

export function useL1Write(onSuccess?: (r: TransactionReceipt) => void) {
  const { connector } = useConnection();
  const [state, setState] = useState<WriteState>({ kind: "idle" });

  const run = useCallback(
    async (call: L1Call, force = false) => {
      if (!connector || !l1Client) return;
      setState({ kind: "working" });
      let hash: Hex;
      try {
        const wallet = await walletOn(connector, L1_CHAIN_ID);
        const account = wallet.account.address;
        if (!force) {
          try {
            await l1Client.simulateContract({ ...call, account } as never);
          } catch (err) {
            return setState({ kind: "simFailed", message: readableError(err), raw: rawError(err), call });
          }
        }
        hash = await wallet.writeContract({ ...call, account, chain: ulakL1, ...(force ? { gas: FORCED_GAS } : {}) } as never);
      } catch (err) {
        return setState({ kind: "error", message: readableError(err), raw: rawError(err) });
      }
      setState({ kind: "pending", hash });
      try {
        const receipt = await l1Client.waitForTransactionReceipt({ hash });
        if (receipt.status === "success") {
          setState({ kind: "success", hash, receipt });
          onSuccess?.(receipt);
        } else setState({ kind: "reverted", hash });
      } catch (err) {
        setState({ kind: "error", message: readableError(err), raw: rawError(err) });
      }
    },
    [connector, onSuccess],
  );

  return { state, run, reset: () => setState({ kind: "idle" }) };
}
