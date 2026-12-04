"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useCallback, useState } from "react";
import { decodeEventLog, type Abi, type Address, type TransactionReceipt } from "viem";
import { useConnection } from "wagmi";
import { invoiceBookAbi } from "@/abi/invoiceBook";
import { contracts } from "@/config/contracts";
import { publicEnv } from "@/config/env";
import { NATIVE_PER_USDC6, formatUsdc, parseUsdc } from "@/lib/amount";
import { l1Client } from "@/lib/clients";
import { toCsv } from "@/lib/csv";
import { TX_ALLOW_LIST_ROLE, allowListRole, getInvoice, isVerified, sellerBalanceUsdc6, sellerLedger } from "@/lib/data";
import { rawError } from "@/lib/errors";
import { statusName } from "@/lib/invoice";
import { MAX_REF_BYTES, encodeRef } from "@/lib/ref";
import { useL1Write } from "@/hooks/useL1Write";
import { TxLink } from "./ExplorerLink";
import { Empty, ErrorBox, Loading } from "./State";
import { WriteStatus } from "./WriteStatus";

const UINT128_MAX = (1n << 128n) - 1n;

export function SellerDashboard() {
  const { address, status } = useConnection();
  if (status !== "connected" || !address) return <Empty>Connect your wallet to see your invoices.</Empty>;
  return <Dashboard seller={address} />;
}

function Dashboard({ seller }: { seller: Address }) {
  const l1 = l1Client!;
  const book = contracts.invoiceBook!;
  const qc = useQueryClient();
  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: ["seller", seller] }), [qc, seller]);

  const access = useQuery({
    queryKey: ["seller", seller, "access"],
    queryFn: async () => {
      const [kyc, role, credit, gas] = await Promise.all([
        isVerified(l1, contracts.kycGate!, seller),
        allowListRole(l1, seller),
        sellerBalanceUsdc6(l1, book, seller),
        l1.getBalance({ address: seller }),
      ]);
      return { kyc, role, credit, gas };
    },
  });
  const ledger = useQuery({
    queryKey: ["seller", seller, "ledger"],
    queryFn: () => sellerLedger(l1, book, seller, publicEnv.invoiceBookDeployBlock, publicEnv.l1LogsChunk),
  });
  const createdIds = (ledger.data ?? []).filter((r) => r.event === "created").map((r) => r.invoiceId!);
  const invoices = useQuery({
    queryKey: ["seller", seller, "invoices", createdIds.map(String).join(",")],
    queryFn: () => Promise.all(createdIds.map(async (id) => ({ id, inv: await getInvoice(l1, book, id) }))),
    enabled: ledger.isSuccess,
  });

  return (
    <>
      <section>
        <h2>Access</h2>
        {access.isPending ? (
          <Loading what="your access" />
        ) : access.isError ? (
          <ErrorBox message="Could not read your status on the L1." raw={rawError(access.error)} />
        ) : (
          <dl>
            <dt>KYC</dt>
            <dd>{access.data.kyc ? "Verified" : "Not verified: payments to your invoices would be refunded."}</dd>
            <dt>L1 transactions (txAllowList)</dt>
            <dd>
              {TX_ALLOW_LIST_ROLE[access.data.role] ?? access.data.role}
              {access.data.role === 0 && ": you cannot send L1 transactions yet. Ask Ulak to enable your address."}
            </dd>
            <dt>Gas on the L1 (native USDC)</dt>
            <dd>{formatUsdc(access.data.gas / NATIVE_PER_USDC6)}{access.data.gas === 0n && " (you need a little to send transactions)"}</dd>
            <dt>Withdrawable</dt>
            <dd>{formatUsdc(access.data.credit)} USDC</dd>
          </dl>
        )}
        <Withdraw disabled={!access.data || access.data.credit === 0n} onDone={refresh} />
      </section>

      <CreateInvoice onDone={refresh} />

      <section>
        <h2>Invoices</h2>
        {ledger.isPending ? (
          <Loading what="your invoices" />
        ) : ledger.isError ? (
          <ErrorBox message="Could not read your invoice history on the L1." raw={rawError(ledger.error)} />
        ) : createdIds.length === 0 ? (
          <Empty>No invoices yet.</Empty>
        ) : (
          <>
            <table>
              <thead>
                <tr>
                  <th>No</th>
                  <th>Ref</th>
                  <th>Amount</th>
                  <th>Paid</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {ledger.data
                  .filter((r) => r.event === "created")
                  .map((r) => {
                    const live = invoices.data?.find((x) => x.id === r.invoiceId)?.inv;
                    return (
                      <tr key={String(r.invoiceId)}>
                        <td>{String(r.invoiceId)}</td>
                        <td>{r.ref || "—"}</td>
                        <td>{formatUsdc(r.amountUsdc6)}</td>
                        <td>{live ? formatUsdc(live.paidUsdc6) : "…"}</td>
                        <td>{live ? statusName(live.status) : "…"}</td>
                        <td>
                          <TxLink hash={r.transactionHash} chain="l1" />
                        </td>
                        <td>
                          <Link href={`/pay/${r.invoiceId}`}>Payment link</Link>
                          {live?.status === 1 && <CancelInvoice id={r.invoiceId!} onDone={refresh} />}
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
            <button onClick={() => download(`ulak-${seller}.csv`, toCsv(ledger.data))}>Download CSV</button>
          </>
        )}
      </section>
    </>
  );
}

function CreateInvoice({ onDone }: { onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [ref, setRef] = useState("");
  const [created, setCreated] = useState<bigint | null>(null);
  const onSuccess = useCallback(
    (r: TransactionReceipt) => {
      for (const log of r.logs) {
        try {
          const e = decodeEventLog({ abi: invoiceBookAbi, topics: log.topics, data: log.data });
          if (e.eventName === "InvoiceCreated") setCreated(e.args.invoiceId);
        } catch {}
      }
      onDone();
    },
    [onDone],
  );
  const w = useL1Write(onSuccess);
  const parsed = parseUsdc(amount, { max: UINT128_MAX });
  let refHex: `0x${string}` | null = null;
  let refError: string | null = null;
  try {
    refHex = encodeRef(ref);
  } catch (err) {
    refError = (err as Error).message;
  }

  return (
    <section>
      <h2>Create an invoice</h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!parsed.ok || !refHex) return;
          setCreated(null);
          w.run({ address: contracts.invoiceBook!, abi: invoiceBookAbi as Abi, functionName: "createInvoice", args: [parsed.value, refHex] });
        }}
      >
        <label>
          Amount (USDC) <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        {amount && !parsed.ok && <p data-state="error">{parsed.error}</p>}
        <label>
          Reference (up to {MAX_REF_BYTES} bytes) <input value={ref} onChange={(e) => setRef(e.target.value)} />
        </label>
        {refError && <p data-state="error">{refError}</p>}
        <button type="submit" disabled={!parsed.ok || !refHex || w.state.kind === "working" || w.state.kind === "pending"}>
          Create invoice
        </button>
      </form>
      <WriteStatus state={w.state} run={w.run} />
      {created !== null && (
        <p data-state="success">
          Invoice {String(created)} created. Send the buyer this link: <Link href={`/pay/${created}`}>/pay/{String(created)}</Link>
        </p>
      )}
    </section>
  );
}

function CancelInvoice({ id, onDone }: { id: bigint; onDone: () => void }) {
  const w = useL1Write(onDone);
  return (
    <>
      <button onClick={() => w.run({ address: contracts.invoiceBook!, abi: invoiceBookAbi as Abi, functionName: "cancelInvoice", args: [id] })}>Cancel</button>
      <WriteStatus state={w.state} run={w.run} />
    </>
  );
}

function Withdraw({ disabled, onDone }: { disabled: boolean; onDone: () => void }) {
  const w = useL1Write(onDone);
  return (
    <>
      <button disabled={disabled} onClick={() => w.run({ address: contracts.invoiceBook!, abi: invoiceBookAbi as Abi, functionName: "withdraw" })}>
        Withdraw to my L1 address
      </button>
      <p>Paid out on Ulak L1.</p>
      <WriteStatus state={w.state} run={w.run} />
    </>
  );
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}
