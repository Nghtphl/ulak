import Link from "next/link";
import { usdc } from "../format";

import { shortfall, type ProofValue, type ProofValues } from "./proof";

const show = (v: ProofValue) => (v.status === "ok" ? usdc(v.usdc6) : v.status === "error" ? "Could not read" : "—");

/** Thin reserves line at the bottom of /seller and /pay. Same values as the landing proof grid. */
export function ReserveStrip({ values }: { values: ProofValues }) {
  const gap = shortfall(values);
  return (
    <aside className="strip" aria-label="Reserves">
      <span>
        Locked on C-Chain{" "}
        <b className="num">{show(values.locked)}</b>
        {values.locked.status === "ok" && " USDC"}
      </span>
      <span>
        Supply on Ulak L1{" "}
        <b className="num">{show(values.supply)}</b>
        {values.supply.status === "ok" && " USDC"}
      </span>
      <span>
        Treasury fees{" "}
        <b className="num">{show(values.treasury)}</b>
        {values.treasury.status === "ok" && " USDC"}
      </span>
      {gap !== null && <span className="pending">Collateral pending: {usdc(gap)} USDC not locked yet</span>}
      <Link href="/#proof">How this is checked</Link>
    </aside>
  );
}
