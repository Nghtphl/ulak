"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { isAddress, type Abi, type Address } from "viem";
import { useConnection } from "wagmi";
import { invoiceBookAbi } from "@/abi/invoiceBook";
import { contracts } from "@/config/contracts";
import { publicEnv } from "@/config/env";
import { NATIVE_PER_USDC6, formatUsdc } from "@/lib/amount";
import { fujiClient, l1Client } from "@/lib/clients";
import { TX_ALLOW_LIST_ROLE, allowListRole, getBacking, getRefunds, isVerified, type RefundEntry } from "@/lib/data";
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
      {publicEnv.bridgeMode === "oneway" && <Proof />}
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
  const oneway = publicEnv.bridgeMode === "oneway";
  const reason =
    oneway
      ? "Queued: returns when the C-Chain exit opens."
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
              <RefundRow key={String(r.refundId)} r={r} canSend={!reason} showSend={!oneway} onDone={() => qc.invalidateQueries({ queryKey: ["refunds"] })} />
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function RefundRow({ r, canSend, showSend, onDone }: { r: RefundEntry; canSend: boolean; showSend: boolean; onDone: () => void }) {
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
            {/* oneway: InvoiceBook.refund always reverts (RefundBridgeUnavailable), so no button. */}
            {showSend && (
              <>
                <button disabled={!canSend} onClick={() => w.run({ address: contracts.invoiceBook!, abi: invoiceBookAbi as Abi, functionName: "refund", args: [r.refundId] })}>
                  Send refund
                </button>
                <WriteStatus state={w.state} run={w.run} />
              </>
            )}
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

/** Every native USDC on the L1 is backed by USDC locked in UlakGateway on C-Chain. */
function Proof() {
  const l1 = l1Client!;
  const { ulakGateway, ulakMinter } = contracts;
  const q = useQuery({
    queryKey: ["backing"],
    queryFn: () => getBacking(fujiClient, l1, { gateway: ulakGateway!, minter: ulakMinter! }, publicEnv.l1LogsChunk),
    enabled: !!ulakGateway && !!ulakMinter,
    refetchInterval: 30_000,
  });
  if (!ulakGateway || !ulakMinter) return null;
  return (
    <section>
      <h2>Proof of backing</h2>
      {q.isPending ? (
        <Loading what="the backing" />
      ) : q.isError ? (
        <ErrorBox message="Could not read the backing." raw={rawError(q.error)} />
      ) : (
        <>
          <dl>
            <dt>Locked on C-Chain</dt>
            <dd>
              {formatUsdc(q.data.lockedUsdc6)} USDC in <AddressLink address={ulakGateway} chain="fuji" /> (payments {formatUsdc(q.data.paidUsdc6)} + collateral{" "}
              {formatUsdc(q.data.collateralUsdc6)})
            </dd>
            <dt>Supply on Ulak</dt>
            <dd>{formatUsdc((q.data.supplyWei + NATIVE_PER_USDC6 - 1n) / NATIVE_PER_USDC6)} USDC (native, rounded up)</dd>
            <dt>Minted for payments</dt>
            <dd>
              {formatUsdc(q.data.mintedUsdc6)} USDC by <AddressLink address={ulakMinter} chain="l1" />
            </dd>
          </dl>
          <p data-state={q.data.lockedUsdc6 * NATIVE_PER_USDC6 >= q.data.supplyWei ? "success" : "error"}>
            {q.data.lockedUsdc6 * NATIVE_PER_USDC6 >= q.data.supplyWei ? "Fully backed: locked ≥ supply." : "Not fully backed: supply is above the locked USDC."}
          </p>
        </>
      )}
    </section>
  );
}
