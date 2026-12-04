"use client";
import { usdc } from "./format";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { isAddress, type Address } from "viem";
import { contracts } from "@/config/contracts";

import { l1Client } from "@/lib/clients";
import { TX_ALLOW_LIST_ROLE, allowListRole, getRefunds, isVerified } from "@/lib/data";
import { rawError } from "@/lib/errors";
import { refundReasonName } from "@/lib/invoice";
import { AddressLink } from "./ExplorerLink";
import { LiveProofGrid } from "./proof/LiveProof";
import { REFUND_QUEUED_TEXT } from "./receipt/Outcome";
import { useIsOperator } from "./site/useIsOperator";
import { Empty, ErrorBox, Loading } from "./State";

/**
 * Operators only (InvoiceBook.isOperator). Read only: with the one-way bridge there is no way back
 * to C-Chain yet, so refunds stay queued on Ulak L1 and there is no "Send refund" button.
 */
export function OpsDashboard() {
  const { address, isOperator, isPending, error } = useIsOperator();
  const title = (
    <div className="titlebar">
      <h1>Refund queue</h1>
    </div>
  );
  if (!address)
    return (
      <>
        {title}
        <div className="panel" style={{ marginTop: "1.25rem" }}>
          <Empty>This page is for Ulak operators. Connect an operator wallet (top right).</Empty>
        </div>
      </>
    );
  if (isPending)
    return (
      <>
        {title}
        <Loading what="your operator role" />
      </>
    );
  if (error)
    return (
      <>
        {title}
        <ErrorBox message="Could not read the operator role on Ulak L1." raw={rawError(error)} />
      </>
    );
  if (!isOperator)
    return (
      <>
        {title}
        <div className="panel" style={{ marginTop: "1.25rem" }}>
          <Empty>This page is for Ulak operators. The connected address is not an InvoiceBook operator.</Empty>
        </div>
      </>
    );
  return (
    <>
      {title}
      <section className="panel" style={{ marginTop: "1.25rem" }} aria-labelledby="backing-title">
        <h2 id="backing-title">Proof of backing</h2>
        <LiveProofGrid />
      </section>
      <RefundQueue />
      <AccessLookup />
    </>
  );
}

function RefundQueue() {
  const l1 = l1Client!;
  const book = contracts.invoiceBook!;
  const refunds = useQuery({ queryKey: ["refunds"], queryFn: () => getRefunds(l1, book) });
  const pending = refunds.data?.filter((r) => !r.done).length;
  return (
    <section className="panel" style={{ marginTop: "1.25rem" }} aria-labelledby="queue-title">
      <h2 id="queue-title">Queued refunds{pending !== undefined && ` (${pending} pending)`}</h2>
      <p className="sub">Read only. Refunds wait on Ulak L1 until the C-Chain exit opens.</p>
      {refunds.isPending ? (
        <Loading what="refunds" />
      ) : refunds.isError ? (
        <ErrorBox message="Could not read refunds on Ulak L1." raw={rawError(refunds.error)} />
      ) : refunds.data.length === 0 ? (
        <Empty>No refunds.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="inv">
            <caption className="sr-only">Refund queue</caption>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Buyer</th>
                <th scope="col" className="num">
                  Amount (USDC)
                </th>
                <th scope="col">Invoice</th>
                <th scope="col">Reason</th>
                <th scope="col">State</th>
              </tr>
            </thead>
            <tbody>
              {refunds.data.map((r) => (
                <tr key={String(r.refundId)}>
                  <td>{String(r.refundId)}</td>
                  <td>
                    <AddressLink address={r.buyer} chain="l1" short />
                  </td>
                  <td className="num">{usdc(r.amountUsdc6)}</td>
                  <td>#{String(r.invoiceId)}</td>
                  <td className="mono">{refundReasonName(r.reason)}</td>
                  <td className="wide">{r.done ? "Sent from Ulak · awaiting relay to C-Chain" : REFUND_QUEUED_TEXT}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function AccessLookup() {
  const l1 = l1Client!;
  const [text, setText] = useState("");
  const addr = isAddress(text.trim()) ? (text.trim() as Address) : null;
  const q = useQuery({
    queryKey: ["access", addr],
    queryFn: async () => ({ kyc: await isVerified(l1, contracts.kycGate!, addr!), role: await allowListRole(l1, addr!) }),
    enabled: !!addr,
  });
  return (
    <section className="panel" style={{ marginTop: "1.5rem" }} aria-labelledby="access-title">
      <h2 id="access-title">KYC and L1 access</h2>
      <p className="sub">Read only. Changes go through contracts/script/ops/access.sh (KycGate and txAllowList together).</p>
      <label className="field" htmlFor="access-addr">
        <span>Address</span>
        <input id="access-addr" className="text-input mono" value={text} onChange={(e) => setText(e.target.value)} placeholder="0x…" aria-invalid={text && !addr ? true : undefined} />
      </label>
      {text && !addr && <p className="field-error">Not an address.</p>}
      {addr &&
        (q.isPending ? (
          <Loading what="access" />
        ) : q.isError ? (
          <ErrorBox message="Could not read." raw={rawError(q.error)} />
        ) : (
          <dl className="facts">
            <dt>Address</dt>
            <dd>
              <AddressLink address={addr} chain="l1" />
            </dd>
            <dt>KYC</dt>
            <dd>{q.data.kyc ? "Verified" : "Not verified"}</dd>
            <dt>txAllowList</dt>
            <dd>{TX_ALLOW_LIST_ROLE[q.data.role] ?? q.data.role}</dd>
          </dl>
        ))}
    </section>
  );
}
