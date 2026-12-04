"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { isAddress, type Abi, type Address } from "viem";
import { useConnection } from "wagmi";
import { invoiceBookAbi } from "@/abi/invoiceBook";
import { contracts } from "@/config/contracts";
import { publicEnv } from "@/config/env";
import { formatUsdc } from "@/lib/amount";
import { l1Client } from "@/lib/clients";
import { TX_ALLOW_LIST_ROLE, allowListRole, getRefunds, isVerified, type RefundEntry } from "@/lib/data";
import { rawError } from "@/lib/errors";
import { refundReasonName } from "@/lib/invoice";
import { useL1Write } from "@/hooks/useL1Write";
import { AddressLink } from "./ExplorerLink";
import { Empty, ErrorBox, Loading } from "./State";
import { WriteStatus } from "./WriteStatus";

/** Read-only for everyone; "Send refund" works only for an InvoiceBook operator in ictt mode. */
export function OpsDashboard() {
  return (
    <>
      <RefundQueue />
      <AccessLookup />
    </>
  );
}

function RefundQueue() {
  const l1 = l1Client!;
  const book = contracts.invoiceBook!;
  const qc = useQueryClient();
  const { address } = useConnection();
  const refunds = useQuery({ queryKey: ["refunds"], queryFn: () => getRefunds(l1, book) });
  const operator = useQuery({
    queryKey: ["operator", address],
    queryFn: () => l1.readContract({ address: book, abi: invoiceBookAbi, functionName: "isOperator", args: [address!] }),
    enabled: !!address,
  });
  const reason =
    publicEnv.bridgeMode === "oneway"
      ? "Refunds are not relayed back to C-Chain in this deployment (BRIDGE_MODE=oneway); they stay queued."
      : !address
        ? "Connect an operator wallet to send refunds."
        : operator.data === false
          ? "The connected address is not an InvoiceBook operator."
          : null;

  return (
    <section>
      <h2>Refund queue</h2>
      {reason && <p data-state="disabled">{reason}</p>}
      {refunds.isPending ? (
        <Loading what="refunds" />
      ) : refunds.isError ? (
        <ErrorBox message="Could not read refunds on the L1." raw={rawError(refunds.error)} />
      ) : refunds.data.length === 0 ? (
        <Empty>No refunds.</Empty>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Id</th>
              <th>Invoice</th>
              <th>Buyer</th>
              <th>Amount</th>
              <th>Reason</th>
              <th>State</th>
            </tr>
          </thead>
          <tbody>
            {refunds.data.map((r) => (
              <RefundRow key={String(r.refundId)} r={r} canSend={!reason} onDone={() => qc.invalidateQueries({ queryKey: ["refunds"] })} />
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function RefundRow({ r, canSend, onDone }: { r: RefundEntry; canSend: boolean; onDone: () => void }) {
  const w = useL1Write(onDone);
  return (
    <tr>
      <td>{String(r.refundId)}</td>
      <td>{String(r.invoiceId)}</td>
      <td>
        <code>{r.buyer}</code>
      </td>
      <td>{formatUsdc(r.amountUsdc6)}</td>
      <td>{refundReasonName(r.reason)}</td>
      <td>
        {r.done ? (
          "Sent"
        ) : (
          <>
            Queued{" "}
            <button disabled={!canSend} onClick={() => w.run({ address: contracts.invoiceBook!, abi: invoiceBookAbi as Abi, functionName: "refund", args: [r.refundId] })}>
              Send refund
            </button>
            <WriteStatus state={w.state} run={w.run} />
          </>
        )}
      </td>
    </tr>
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
    <section>
      <h2>KYC and L1 access</h2>
      <p>Read only. Changes go through contracts/script/ops/access.sh (KycGate + txAllowList together).</p>
      <label>
        Address <input value={text} onChange={(e) => setText(e.target.value)} placeholder="0x…" />
      </label>
      {text && !addr && <p data-state="error">Not an address.</p>}
      {addr && (q.isPending ? <Loading what="access" /> : q.isError ? <ErrorBox message="Could not read." raw={rawError(q.error)} /> : (
        <p>
          <AddressLink address={addr} chain="l1" />: KYC {q.data.kyc ? "verified" : "not verified"}; txAllowList {TX_ALLOW_LIST_ROLE[q.data.role] ?? q.data.role}
        </p>
      ))}
    </section>
  );
}
