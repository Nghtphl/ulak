"use client";
import type { Hex } from "viem";
import { Button } from "@/components/form/Button";
import { KycBadge } from "@/components/form/KycBadge";
import { ProofGrid } from "@/components/proof/ProofGrid";
import { ReserveStrip } from "@/components/proof/ReserveStrip";
import type { ProofValues } from "@/components/proof/proof";
import { Journey } from "@/components/receipt/Journey";
import { FailedOutcome, Outcome } from "@/components/receipt/Outcome";
import { Receipt, Tear } from "@/components/receipt/Receipt";
import { Stamp } from "@/components/receipt/Stamp";
import { WriteStatus } from "@/components/WriteStatus";
import type { L1Outcome } from "@/lib/bridge/types";
import type { JourneyState } from "@/lib/journey";

// Placeholders, deliberately not real: 0x00…01, 0x00…02, ...
const H = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as Hex;
const A = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as `0x${string}`;
const noop = () => {};

const applied = (paid: bigint, status: number, refunds: bigint = 0n): L1Outcome => ({
  kind: "applied",
  l1TxHash: H(3),
  applied: { invoiceId: 1n, buyer: A(1), seller: A(2), appliedUsdc6: 7_000_000n, paidUsdc6: paid, status },
  refunds: refunds ? [{ refundId: 1n, buyer: A(1), invoiceId: 1n, amountUsdc6: refunds, reason: 2 }] : [],
});
const refunded: L1Outcome = { kind: "refunded", l1TxHash: H(3), refunds: [{ refundId: 2n, buyer: A(1), invoiceId: 1n, amountUsdc6: 7_000_000n, reason: 0 }] };

const J: Record<string, JourneyState> = {
  signing: { stage: "signing", since: 0 },
  submitting: { stage: "signed", since: 0 },
  submitted: { stage: "submitted", since: 0, txHash: H(1) },
  relaying: { stage: "relayed", since: Date.now(), txHash: H(1), messageId: H(2) },
  timeout: { stage: "timeout", timedOutIn: "relayed", since: 0, txHash: H(1), messageId: H(2) },
  partial: { stage: "recorded", since: 0, txHash: H(1), messageId: H(2), outcome: applied(7_000_000n, 2) },
  paid: { stage: "recorded", since: 0, txHash: H(1), messageId: H(2), outcome: applied(12_000_000n, 3, 1_000_000n) },
  refunded: { stage: "recorded", since: 0, txHash: H(1), messageId: H(2), outcome: refunded },
  failedApi: { stage: "failed", since: 0, error: "The paying address is not KYC-verified on Ulak." },
};

const P: Record<string, ProofValues> = {
  loading: { locked: { status: "loading" }, supply: { status: "loading" }, treasury: { status: "loading" } },
  error: { locked: { status: "error" }, supply: { status: "ok", usdc6: 5_000_000n }, treasury: { status: "error" } },
  short: { locked: { status: "ok", usdc6: 0n }, supply: { status: "ok", usdc6: 5_000_000n }, treasury: { status: "ok", usdc6: 2_100n } },
  backed: { locked: { status: "ok", usdc6: 5_000_000n }, supply: { status: "ok", usdc6: 5_000_000n }, treasury: { status: "ok", usdc6: 2_100n } },
};

function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ margin: "2rem 0" }} aria-label={title}>
      <h2 style={{ fontSize: "1.1rem" }}>{title}</h2>
      {children}
    </section>
  );
}

export function PreviewStates() {
  return (
    <div className="paper-bg wrap-narrow" style={{ maxWidth: 760 }}>
      <h1>View states</h1>
      <p className="example-banner">Example data for development only. Hashes and addresses are placeholders, not real transactions.</p>

      <Box title="Stamps">
        <div style={{ display: "flex", gap: "1.5rem", flexWrap: "wrap" }}>
          {[1, 2, 3, 4].map((s) => (
            <Stamp key={s} status={s} />
          ))}
        </div>
      </Box>

      {Object.entries(J).map(([k, s]) => (
        <Box key={k} title={`Journey: ${k}`}>
          <Receipt className="receipt-out">
            <h3 style={{ margin: 0 }}>Payment receipt</h3>
            <Tear />
            <Journey state={s} lastProgress={k === "failedApi" ? "signed" : undefined} />
            {s.outcome && <Outcome outcome={s.outcome} invoiceId="1" remainingUsdc6={s.outcome.kind === "applied" && s.outcome.applied.status === 2 ? 5_000_000n : 0n} onPayRemaining={noop} onPayDifferent={noop} />}
            {s.stage === "failed" && <FailedOutcome error={s.error} onRetry={noop} />}
          </Receipt>
        </Box>
      ))}

      {Object.entries(P).map(([k, v]) => (
        <Box key={k} title={`Proof: ${k}`}>
          <ProofGrid values={v} />
          <ReserveStrip values={v} />
        </Box>
      ))}

      <Box title="L1 write states">
        <WriteStatus state={{ kind: "error", message: "Not allowed", raw: `cannot issue transaction from non-allow listed address: ${A(9)}` }} run={noop} />
        <WriteStatus state={{ kind: "simFailed", message: "Your wallet is not KYC-verified on Ulak (NotVerified).", raw: "NotVerified", call: { address: A(5), abi: [], functionName: "createInvoice" } }} run={noop} />
        <WriteStatus state={{ kind: "pending", hash: H(4) }} run={noop} />
        <WriteStatus state={{ kind: "reverted", hash: H(4) }} run={noop} />
      </Box>

      <Box title="Buttons and badges">
        <div style={{ display: "flex", gap: ".75rem", flexWrap: "wrap", alignItems: "center" }}>
          <Button variant="primary">Sign &amp; pay 7 USDC</Button>
          <Button variant="primary" loading loadingText="Waiting for your signature…">
            Sign &amp; pay
          </Button>
          <Button variant="secondary">Download CSV</Button>
          <Button variant="warn">Send anyway</Button>
          <KycBadge verified={true} />
          <KycBadge verified={false} />
          <KycBadge verified={undefined} />
        </div>
        <Button variant="secondary" disabled disabledReason="Nothing to withdraw yet. Paid invoices add to this balance.">
          Withdraw
        </Button>
      </Box>
    </div>
  );
}
