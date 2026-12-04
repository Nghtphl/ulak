"use client";
import type { L1Call, WriteState } from "@/hooks/useL1Write";
import { TxLink } from "./ExplorerLink";
import { Button } from "./form/Button";

/** The node refuses senders that are not on the txAllowList before the tx reaches a block. */
const isAllowListRefusal = (raw: string) => /allow ?list/i.test(raw);

/**
 * Status of one L1 write. `successText` replaces the generic "Done" line (e.g. "Paid out on Ulak L1.").
 * The raw RPC text of a refused transaction is shown verbatim: it is the proof the allowlist works.
 */
export function WriteStatus({
  state,
  run,
  successText = "Done.",
}: {
  state: WriteState;
  run: (call: L1Call, force?: boolean) => void;
  successText?: string;
}) {
  switch (state.kind) {
    case "idle":
      return null;
    case "working":
      return (
        <p className="status" role="status">
          Confirm in your wallet…
        </p>
      );
    case "simFailed":
      return (
        <div className="note warn" role="alert">
          <strong>{state.message}</strong>
          <p>The transaction would fail, so it was not sent.</p>
          <Button variant="warn" onClick={() => run(state.call, true)}>
            Send anyway
          </Button>{" "}
          <span className="sub">Sends it so you can see the chain&apos;s answer.</span>
        </div>
      );
    case "error":
      return isAllowListRefusal(state.raw) ? (
        <div className="rpc-error" role="alert">
          <strong>Rejected by Ulak L1 before reaching a block</strong>
          <pre>{state.raw}</pre>
          <span className="sub">There is no explorer link: the transaction never entered the chain.</span>
        </div>
      ) : (
        <div className="rpc-error" role="alert">
          <strong>{state.message}</strong>
          {state.raw && state.raw !== state.message && <pre>{state.raw}</pre>}
        </div>
      );
    case "pending":
      return (
        <p className="status" role="status">
          Sent <TxLink hash={state.hash} chain="l1" />, waiting for Ulak L1…
        </p>
      );
    case "success":
      return (
        <p className="status" data-tone="ok" role="status">
          {successText} <TxLink hash={state.hash} chain="l1" />
        </p>
      );
    case "reverted":
      return (
        <p className="status" data-tone="error" role="alert">
          Reverted on Ulak L1: <TxLink hash={state.hash} chain="l1" />
        </p>
      );
  }
}
