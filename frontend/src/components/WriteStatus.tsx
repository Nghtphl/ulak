"use client";
import type { L1Call, WriteState } from "@/hooks/useL1Write";
import { TxLink } from "./ExplorerLink";
import { ErrorBox } from "./State";

export function WriteStatus({ state, run }: { state: WriteState; run: (call: L1Call, force?: boolean) => void }) {
  switch (state.kind) {
    case "idle":
      return null;
    case "working":
      return <p data-state="loading">Confirm in your wallet...</p>;
    case "simFailed":
      return (
        <div data-state="error">
          <ErrorBox message={state.message} raw={state.raw} />
          <button onClick={() => run(state.call, true)}>Send anyway</button>
        </div>
      );
    case "error":
      return <ErrorBox message={state.message} raw={state.raw} />;
    case "pending":
      return (
        <p data-state="loading">
          Sent <TxLink hash={state.hash} chain="l1" />, waiting for the L1...
        </p>
      );
    case "success":
      return (
        <p data-state="success">
          Done: <TxLink hash={state.hash} chain="l1" />
        </p>
      );
    case "reverted":
      return (
        <p data-state="error">
          Reverted on the L1: <TxLink hash={state.hash} chain="l1" />
        </p>
      );
  }
}
