// Maps the payment state machine (lib/journey.ts) onto the four receipt lines. All knowledge of
// journey stages lives here, so a change in lib/journey is a one-file fix on the view side.
import type { JourneyState, Stage } from "@/lib/journey";

export type StepState = "todo" | "active" | "done" | "warn";
export type StepKey = "signed" | "cchain" | "relay" | "ulak";
export const STEP_KEYS: StepKey[] = ["signed", "cchain", "relay", "ulak"];

/** Stages that move the receipt forward; `failed`/`rejected`/`timeout` keep the last one. */
const PROGRESS: Stage[] = ["signing", "signed", "submitted", "relayed", "recorded"];
export const isProgress = (s: Stage) => PROGRESS.includes(s);

/**
 * `lastProgress` is the last progress stage before a failure (the reducer does not keep it).
 * Without it a failure is placed by what the state still holds: a C-Chain tx hash means the
 * C-Chain step failed, otherwise the submission did.
 */
export function journeySteps(s: JourneyState, lastProgress?: Stage): StepState[] {
  const stage = s.stage === "timeout" ? s.timedOutIn! : s.stage;
  switch (stage) {
    case "idle":
      return ["todo", "todo", "todo", "todo"];
    case "signing":
      return ["active", "todo", "todo", "todo"];
    case "signed":
    case "submitted":
      return ["done", "active", "todo", "todo"];
    case "relayed":
      return ["done", "done", "active", "todo"];
    case "recorded": {
      const o = s.outcome!;
      const ok = o.kind === "applied";
      return ["done", "done", "done", ok ? "done" : "warn"];
    }
    case "rejected":
      return ["warn", "todo", "todo", "todo"];
    case "failed": {
      const at = lastProgress ?? (s.messageId ? "relayed" : s.txHash ? "submitted" : "signed");
      if (at === "signing") return ["warn", "todo", "todo", "todo"];
      if (at === "relayed") return ["done", "done", "warn", "todo"];
      return ["done", "warn", "todo", "todo"];
    }
    default:
      return ["todo", "todo", "todo", "todo"];
  }
}
