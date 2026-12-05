"use client";
// Drives the pure journey reducer with real I/O: Fuji receipt -> messageID -> L1 outcome.
// The C-Chain tx hash is kept in localStorage (and ?tx= in the URL) so a reload resumes.
import { useCallback, useEffect, useReducer, useState } from "react";
import type { Hex } from "viem";
import type { BridgeAdapter } from "@/lib/bridge/types";
import { fujiClient } from "@/lib/clients";
import { readableError } from "@/lib/errors";
import { initialJourney, receiptMismatch, reduce, type JourneyEvent } from "@/lib/journey";

const POLL_MS = 5_000;
type EventInput = JourneyEvent extends infer E ? (E extends JourneyEvent ? Omit<E, "at"> : never) : never;

const storageKey = (invoiceId: string) => `ulak:pay:${invoiceId}`;

export function useJourney(invoiceId: string, bridge: BridgeAdapter | null) {
  const [state, dispatchRaw] = useReducer(reduce, undefined, () => initialJourney(0));
  const dispatch = useCallback((e: EventInput) => dispatchRaw({ ...e, at: Date.now() } as JourneyEvent), []);
  /** Why a resumed tx was dropped (it pays another invoice, or is not a payment). */
  const [notice, setNotice] = useState<string | null>(null);

  /** Drops the remembered tx of this invoice (localStorage and ?tx=). */
  const forget = useCallback((hash?: string) => {
    // With a hash: only that one (a rejected ?tx= must not erase this invoice's real stored payment).
    if (!hash || localStorage.getItem(storageKey(invoiceId)) === hash) localStorage.removeItem(storageKey(invoiceId));
    const url = new URL(window.location.href);
    url.searchParams.delete("tx");
    window.history.replaceState(null, "", url);
  }, [invoiceId]);

  // Resume from ?tx= or the last payment of this invoice in this browser.
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("tx");
    const tx = fromUrl && /^0x[0-9a-fA-F]{64}$/.test(fromUrl) ? fromUrl : localStorage.getItem(storageKey(invoiceId));
    if (tx) dispatch({ type: "RESUME", txHash: tx as Hex });
  }, [invoiceId, dispatch]);

  useEffect(() => {
    if (!state.txHash) return;
    localStorage.setItem(storageKey(invoiceId), state.txHash);
    const url = new URL(window.location.href);
    if (url.searchParams.get("tx") !== state.txHash) {
      url.searchParams.set("tx", state.txHash);
      window.history.replaceState(null, "", url);
    }
  }, [invoiceId, state.txHash]);

  const waitingFor = state.stage === "timeout" ? state.timedOutIn : state.stage;

  // submitted -> receipt
  useEffect(() => {
    if (waitingFor !== "submitted" || !state.txHash || !bridge) return;
    let stop = false;
    (async () => {
      while (!stop) {
        try {
          const r = await fujiClient.getTransactionReceipt({ hash: state.txHash! });
          if (stop) return;
          const mismatch = r.status === "success" ? receiptMismatch(bridge.invoiceIdFromReceipt(r), invoiceId) : null;
          if (mismatch) {
            forget(state.txHash!);
            setNotice(mismatch);
            return dispatch({ type: "RESET" });
          }
          dispatch({ type: "RECEIPT", success: r.status === "success", messageId: bridge.messageIdFromReceipt(r) });
          return;
        } catch {
          // not mined yet (or unknown): keep polling
        }
        await new Promise((res) => setTimeout(res, POLL_MS));
      }
    })();
    return () => {
      stop = true;
    };
  }, [waitingFor, state.txHash, bridge, dispatch, invoiceId, forget]);

  // relayed -> L1 outcome
  useEffect(() => {
    if (waitingFor !== "relayed" || !state.messageId || !bridge) return;
    let stop = false;
    (async () => {
      while (!stop) {
        try {
          const o = await bridge.findOutcome(state.messageId!);
          if (o && !stop) return dispatch({ type: "OUTCOME", outcome: o });
        } catch {
          // L1 RPC hiccup: retry
        }
        await new Promise((res) => setTimeout(res, POLL_MS));
      }
    })();
    return () => {
      stop = true;
    };
  }, [waitingFor, state.messageId, bridge, dispatch]);

  // timeouts
  useEffect(() => {
    if (state.stage !== "submitted" && state.stage !== "relayed") return;
    const t = setInterval(() => dispatch({ type: "TICK" }), POLL_MS);
    return () => clearInterval(t);
  }, [state.stage, dispatch]);

  const fail = useCallback((err: unknown) => dispatch({ type: "FAILED", error: readableError(err) }), [dispatch]);
  const reset = useCallback(() => {
    forget();
    setNotice(null);
    dispatch({ type: "RESET" });
  }, [forget, dispatch]);

  return { state, dispatch, fail, reset, notice };
}
