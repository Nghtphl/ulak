"use client";
import { useEffect, useState } from "react";
import type { JourneyState, Stage } from "@/lib/journey";
import { TxLink } from "../ExplorerLink";
import { ChainBadge, type Chain } from "./ChainBadge";
import { STEP_KEYS, journeySteps, type StepKey } from "./journeySteps";

const STEPS: Record<StepKey, { title: string; chain: Chain }> = {
  signed: { title: "Signed", chain: "you" },
  cchain: { title: "Submitted on C-Chain", chain: "c" },
  relay: { title: "Relaying to Ulak", chain: "icm" },
  ulak: { title: "Recorded on Ulak", chain: "l1" },
};

/** After this long in "relaying", say so (the state machine's own timeout comes much later). */
const STILL_RELAYING_MS = 60_000;

/** The four-line payment receipt: Signed → C-Chain → Avalanche ICM → Ulak L1, each with its tx. */
export function Journey({ state, lastProgress }: { state: JourneyState; lastProgress?: Stage }) {
  const steps = journeySteps(state, lastProgress);
  const stage = state.stage === "timeout" ? state.timedOutIn : state.stage;
  const [now, setNow] = useState(() => state.since);
  useEffect(() => {
    if (stage !== "relayed") return;
    const t = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(t);
  }, [stage]);
  const stillRelaying = state.stage === "timeout" || (stage === "relayed" && now - state.since > STILL_RELAYING_MS);

  const meta: Record<StepKey, React.ReactNode> = {
    signed:
      steps[0] === "active"
        ? "Confirm the signature in your wallet…"
        : steps[0] === "warn"
          ? state.error
          : steps[0] === "done"
            ? "Signed in your wallet, no gas"
            : null,
    cchain: state.txHash ? (
      <>
        <TxLink hash={state.txHash} chain="fuji" />
        {steps[1] === "active" && (state.stage === "timeout" ? " · Taking longer than usual. This page keeps checking." : " · waiting for confirmation")}
        {steps[1] === "warn" && ` · ${state.error ?? "Failed."}`}
      </>
    ) : steps[1] === "active" ? (
      "Ulak is submitting your signature…"
    ) : steps[1] === "warn" ? (
      state.error
    ) : null,
    relay:
      steps[2] === "active"
        ? stillRelaying
          ? "Still relaying. You can close this page and come back with the same link."
          : "Avalanche ICM is carrying the payment to Ulak…"
        : steps[2] === "done"
          ? "Delivered"
          : steps[2] === "warn"
            ? state.error
            : null,
    ulak: state.outcome ? <TxLink hash={state.outcome.l1TxHash} chain="l1" /> : null,
  };

  return (
    <ol className="journey" aria-label="Payment journey">
      {STEP_KEYS.map((k, i) => (
        <li key={k} data-state={steps[i]} aria-current={steps[i] === "active" ? "step" : undefined}>
          <span className="step-title">{STEPS[k].title}</span>
          <ChainBadge chain={STEPS[k].chain} />
          <span className="step-meta">{meta[k]}</span>
        </li>
      ))}
    </ol>
  );
}
