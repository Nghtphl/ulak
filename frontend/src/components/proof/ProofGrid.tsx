
import { usdc } from "../format";
import { proofSentence, shortfall, type ProofValue, type ProofValues } from "./proof";

function Cell({ label, v, linkText }: { label: string; v: ProofValue; linkText: string }) {
  return (
    <div>
      <span className="k">{label}</span>
      {v.status === "ok" ? (
        <>
          <span className="v">{usdc(v.usdc6)}</span> <span className="sub">USDC</span>
          {v.block !== undefined && <span className="why">Read live on Ulak L1, block #{String(v.block)}</span>}
          {v.href && (
            <a href={v.href} target="_blank" rel="noreferrer">
              {linkText} ↗
            </a>
          )}
        </>
      ) : (
        <>
          <span className="v" aria-label="no value">
            —
          </span>
          <span className="why" role={v.status === "error" ? "alert" : undefined}>
            {v.status === "loading" ? "Reading…" : v.status === "error" ? "Could not read" : v.reason}
          </span>
        </>
      )}
    </div>
  );
}

/** Landing "On-chain proof": three values read from chain, a sentence derived from them. */
export function ProofGrid({ values, className = "" }: { values: ProofValues; className?: string }) {
  const gap = shortfall(values);
  return (
    <>
      <p className={className}>{proofSentence(values)}</p>
      <div className={`proof ${className}`}>
        <Cell label="Locked on C-Chain" v={values.locked} linkText="UlakGateway on Snowtrace" />
        <Cell label="Supply on Ulak L1" v={values.supply} linkText="" />
        <Cell label="Fees to treasury" v={values.treasury} linkText="" />
      </div>
      {gap !== null && <p className={`proof-note ${className}`}>Collateral pending: {usdc(gap)} USDC not locked yet.</p>}
    </>
  );
}
