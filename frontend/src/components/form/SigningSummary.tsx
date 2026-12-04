import type { Address } from "viem";
import { AddressLink } from "../ExplorerLink";

/** What the buyer is about to sign, in plain words, before the wallet opens. */
export function SigningSummary({ amount, to, toName, validMinutes }: { amount: string | null; to: Address; toName: string; validMinutes: number }) {
  return (
    <dl className="summary" aria-label="What you are signing">
      <dt>You authorize</dt>
      <dd className="num">{amount ? `${amount} USDC` : "—"}</dd>
      <dt>To</dt>
      <dd>
        {toName} <AddressLink address={to} chain="fuji" short />
      </dd>
      <dt>Network</dt>
      <dd>Avalanche Fuji C-Chain (43113)</dd>
      <dt>Valid for</dt>
      <dd>{validMinutes} minutes after you sign</dd>
      <dt>Network fee</dt>
      <dd>None for you. Ulak pays it.</dd>
    </dl>
  );
}
