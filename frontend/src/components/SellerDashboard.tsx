"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { decodeEventLog, type Abi, type Address, type Hex, type TransactionReceipt } from "viem";
import { useConnection } from "wagmi";
import { invoiceBookAbi } from "@/abi/invoiceBook";
import { L1_CHAIN_ID } from "@/config/chains";
import { contracts } from "@/config/contracts";
import { publicEnv } from "@/config/env";
import { NATIVE_PER_USDC6, formatUsdc, parseUsdc } from "@/lib/amount";
import { l1Client } from "@/lib/clients";
import { toCsv } from "@/lib/csv";
import { allowListRole, getInvoice, isVerified, sellerBalanceUsdc6, sellerLedger } from "@/lib/data";
import { rawError } from "@/lib/errors";
import { statusName } from "@/lib/invoice";
import { MAX_REF_BYTES, encodeRef } from "@/lib/ref";
import { useL1Write } from "@/hooks/useL1Write";
import { TxLink } from "./ExplorerLink";
import { AmountInput } from "./form/AmountInput";
import { Button } from "./form/Button";
import { ChainBadge } from "./receipt/ChainBadge";
import { Receipt } from "./receipt/Receipt";
import { ConfirmDialog } from "./seller/ConfirmDialog";
import { Empty, ErrorBox, Loading } from "./State";
import { WriteStatus } from "./WriteStatus";

const UINT128_MAX = (1n << 128n) - 1n;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const payUrl = (id: bigint) => `${typeof window === "undefined" ? "" : window.location.origin}/pay/${id}`;

function TitleBar({ seller, badge }: { seller?: Address; badge?: React.ReactNode }) {
  return (
    <div className="titlebar">
      <div>
        <h1>Invoices</h1>
        <span className="sub">
          Issued on <ChainBadge chain="l1" /> · chain {L1_CHAIN_ID}
        </span>
      </div>
      {seller && (
        <div className="acct">
          <span className="mono" title={seller}>
            {short(seller)}
          </span>
          {badge}
        </div>
      )}
    </div>
  );
}

export function SellerDashboard() {
  const { address, status } = useConnection();
  if (status !== "connected" || !address)
    return (
      <>
        <TitleBar />
        <div className="panel" style={{ marginTop: "1.25rem" }}>
          <Empty>Connect your wallet (top right) to issue invoices and see your ledger.</Empty>
        </div>
      </>
    );
  return <Dashboard seller={address} />;
}

function Dashboard({ seller }: { seller: Address }) {
  const l1 = l1Client!;
  const book = contracts.invoiceBook!;
  const qc = useQueryClient();
  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: ["seller", seller] }), [qc, seller]);
  const [freshId, setFreshId] = useState<bigint | null>(null);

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

  const a = access.data;
  const roleKey = !a ? null : a.role === 0 ? "none" : a.kyc ? "enabled" : "kycRevoked";
  const badge = roleKey && (
    <span className="role" data-role={roleKey}>
      {roleKey === "enabled" ? "Allowlisted · KYC verified" : roleKey === "none" ? "Not allowlisted" : "Allowlisted · not KYC-verified"}
    </span>
  );

  return (
    <>
      <TitleBar seller={seller} badge={badge} />
      {access.isError && <ErrorBox message="Could not read your status on Ulak L1." raw={rawError(access.error)} />}
      {a && a.role !== 0 && !a.kyc && (
        <div className="note warn" role="alert">
          <strong>This wallet is not KYC-verified.</strong>
          <p>
            It can send transactions, but <code>createInvoice</code> reverts with <code>NotVerified</code>, and Ulak refuses payments to your invoices until you
            are verified again.
          </p>
        </div>
      )}

      <div className="seller-top">
        <CreateInvoice
          blocked={a?.role === 0}
          onCreated={(id) => {
            setFreshId(id);
            refresh();
          }}
        />
        <section className="panel wallet" aria-labelledby="bal-title">
          <h2 id="bal-title">Available to withdraw</h2>
          {access.isPending ? (
            <Loading what="your balance" />
          ) : a ? (
            <>
              <div className="v">
                {formatUsdc(a.credit)} <span className="sub">USDC</span>
              </div>
              <Withdraw credit={a.credit} onDone={refresh} />
              <p className="sub">
                Gas on Ulak L1: <span className="num">{formatUsdc(a.gas / NATIVE_PER_USDC6)}</span> USDC
                {a.gas === 0n && ". You need a little to send transactions."}
              </p>
            </>
          ) : null}
        </section>
      </div>

      <section className="panel ledger" aria-labelledby="ledger-title">
        <div className="head">
          <h2 id="ledger-title">Ledger</h2>
          {ledger.isSuccess && ledger.data.length > 0 && (
            <Button variant="secondary" onClick={() => download(`ulak-${seller}.csv`, toCsv(ledger.data))}>
              Download CSV
            </Button>
          )}
        </div>
        {ledger.isPending ? (
          <Loading what="your invoices from Ulak L1" />
        ) : ledger.isError ? (
          <ErrorBox message="Could not read invoices from Ulak L1." raw={rawError(ledger.error)}>
            <Button variant="secondary" onClick={() => ledger.refetch()}>
              Retry
            </Button>
          </ErrorBox>
        ) : createdIds.length === 0 ? (
          <Empty>No invoices yet. Create one and send the pay link to your buyer.</Empty>
        ) : (
          <InvoiceTable
            rows={ledger.data
              .filter((r) => r.event === "created")
              .map((r) => ({ id: r.invoiceId!, ref: r.ref, amountUsdc6: r.amountUsdc6, inv: invoices.data?.find((x) => x.id === r.invoiceId)?.inv }))}
            freshId={freshId}
            onChanged={refresh}
          />
        )}
      </section>
    </>
  );
}

type Row = { id: bigint; ref?: string; amountUsdc6?: bigint; inv?: Awaited<ReturnType<typeof getInvoice>> };

function InvoiceTable({ rows, freshId, onChanged }: { rows: Row[]; freshId: bigint | null; onChanged: () => void }) {
  const [cancelId, setCancelId] = useState<bigint | null>(null);
  const cancel = useL1Write(onChanged);
  return (
    <>
      <div className="table-wrap">
        <table className="inv">
          <caption className="sr-only">Invoices</caption>
          <thead>
            <tr>
              <th scope="col">No.</th>
              <th scope="col">Reference</th>
              <th scope="col" className="num">
                Total (USDC)
              </th>
              <th scope="col">Paid</th>
              <th scope="col">Status</th>
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const total = r.inv?.amountUsdc6 ?? r.amountUsdc6 ?? 0n;
              const paid = r.inv?.paidUsdc6;
              const pct = paid !== undefined && total > 0n ? Number((paid * 100n) / total) : 0;
              const s = r.inv ? statusName(r.inv.status) : null;
              return (
                <tr key={String(r.id)} className={freshId === r.id ? "fresh" : undefined}>
                  <td>#{String(r.id)}</td>
                  <td className="mono">{r.ref || "—"}</td>
                  <td className="num">{formatUsdc(total)}</td>
                  <td>
                    <span className="num">{paid !== undefined ? formatUsdc(paid) : "…"}</span>
                    <div className="paidbar" aria-hidden="true">
                      <span style={{ "--p": `${pct}%` } as React.CSSProperties} />
                    </div>
                  </td>
                  <td>{s ? <span className="badge" data-s={s}>{s === "Partial" ? "Partially paid" : s}</span> : "…"}</td>
                  <td className="actions">
                    <CopyLink id={r.id} /> <Link href={`/pay/${r.id}`}>Open</Link>
                    {r.inv?.status === 1 && (
                      <>
                        {" "}
                        <button type="button" className="btn btn-ghost danger" onClick={() => setCancelId(r.id)}>
                          Cancel
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <WriteStatus state={cancel.state} run={cancel.run} successText="Invoice cancelled." />
      <ConfirmDialog
        open={cancelId !== null}
        title="Cancel invoice"
        text={cancelId !== null ? `Cancel invoice #${cancelId}? The pay link stops working. This cannot be undone.` : ""}
        keepLabel="Keep invoice"
        confirmLabel="Cancel invoice"
        onKeep={() => setCancelId(null)}
        onConfirm={() => {
          const id = cancelId;
          setCancelId(null);
          if (id !== null) cancel.run({ address: contracts.invoiceBook!, abi: invoiceBookAbi as Abi, functionName: "cancelInvoice", args: [id] });
        }}
      />
    </>
  );
}

function CopyLink({ id }: { id: bigint }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-ghost"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(payUrl(id));
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          // Clipboard blocked: the "Open" link next to it still carries the URL.
        }
      }}
    >
      <span aria-live="polite">{copied ? "Copied" : "Copy pay link"}</span>
    </button>
  );
}

type Created = { id: bigint; amount: string; ref: string; hash: Hex };

function CreateInvoice({ blocked, onCreated }: { blocked: boolean; onCreated: (id: bigint) => void }) {
  const [amount, setAmount] = useState("");
  const [ref, setRef] = useState("");
  const [tried, setTried] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);
  const submitted = useRef({ amount: "", ref: "" });
  const amountRef = useRef<HTMLDivElement>(null);
  const onSuccess = useCallback(
    (r: TransactionReceipt) => {
      for (const log of r.logs) {
        try {
          const e = decodeEventLog({ abi: invoiceBookAbi, topics: log.topics, data: log.data });
          if (e.eventName === "InvoiceCreated") {
            setCreated({ id: e.args.invoiceId, hash: r.transactionHash, ...submitted.current });
            onCreated(e.args.invoiceId);
          }
        } catch {}
      }
      setAmount("");
      setRef("");
      setTried(false);
    },
    [onCreated],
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
  const busy = w.state.kind === "working" || w.state.kind === "pending";

  function send(force: boolean) {
    setTried(true);
    if (!parsed.ok || !refHex) {
      amountRef.current?.querySelector("input")?.focus();
      return;
    }
    setCreated(null);
    submitted.current = { amount: formatUsdc(parsed.value), ref };
    w.run({ address: contracts.invoiceBook!, abi: invoiceBookAbi as Abi, functionName: "createInvoice", args: [parsed.value, refHex] }, force);
  }

  return (
    <div>
      {blocked && (
        <div className="note error" role="alert" style={{ marginTop: 0, marginBottom: "1rem" }}>
          <strong>This wallet cannot create invoices.</strong>
          <p>
            It is not on the Ulak L1 allowlist (role 0), so the chain refuses its transactions before they reach a block. Ask the operator to approve it.
          </p>
          <Button variant="warn" onClick={() => send(true)} loading={busy} loadingText="Sending…">
            Send anyway
          </Button>{" "}
          <span className="sub">Sends the transaction so you can see the chain&apos;s answer.</span>
        </div>
      )}
      <section className="panel issue" aria-labelledby="create-title">
        <h2 id="create-title">Issue a new invoice</h2>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            if (!blocked) send(false);
          }}
        >
          <div ref={amountRef}>
            <AmountInput
              id="f-amount"
              label="Amount"
              placeholder="12.00"
              value={amount}
              onChange={setAmount}
              error={(tried || amount) && !parsed.ok ? (amount ? parsed.error : "Enter an amount, e.g. 12 or 12.50.") : null}
            />
          </div>
          <div>
            <label className="field" htmlFor="f-ref">
              <span>Your invoice number</span>
              <input className="text-input" id="f-ref" autoComplete="off" value={ref} onChange={(e) => setRef(e.target.value)} aria-invalid={refError ? true : undefined} aria-describedby="f-ref-error" />
            </label>
            <p className="field-error" id="f-ref-error" aria-live="polite" hidden={!refError}>
              {refError}
            </p>
            <p className="sub" style={{ margin: ".3rem 0 0" }}>
              Optional, up to {MAX_REF_BYTES} bytes. It goes into the accountant&apos;s CSV.
            </p>
          </div>
          <div className="full">
            <Button
              type="submit"
              variant="primary"
              disabled={blocked}
              disabledReason="Locked: this wallet is not on the Ulak allowlist, so the chain will refuse its transactions."
              loading={busy}
              loadingText={w.state.kind === "pending" ? "Creating on Ulak L1…" : "Confirm in your wallet…"}
            >
              Create invoice
            </Button>
            {w.state.kind !== "success" && <WriteStatus state={w.state} run={w.run} />}
          </div>
        </form>
      </section>
      <div className="printed" aria-live="polite">
        {created && (
          <Receipt>
            <ul className="print">
              <li>
                <strong style={{ fontFamily: "var(--font-head)", fontSize: "1.1rem" }}>Invoice #{String(created.id)}</strong>
                <ChainBadge chain="l1" />
              </li>
              <li>
                <span className="k">Amount</span>
                <span className="num">{created.amount} USDC</span>
              </li>
              <li>
                <span className="k">Reference</span>
                <span className="mono">{created.ref || "—"}</span>
              </li>
              <li>
                <span className="k">Transaction</span>
                <TxLink hash={created.hash} chain="l1" />
              </li>
              <li className="link-line">
                <span className="mono" style={{ overflowWrap: "anywhere" }}>
                  {payUrl(created.id)}
                </span>
                <CopyLink id={created.id} />
              </li>
            </ul>
          </Receipt>
        )}
      </div>
    </div>
  );
}

function Withdraw({ credit, onDone }: { credit: bigint; onDone: () => void }) {
  const w = useL1Write(onDone);
  const busy = w.state.kind === "working" || w.state.kind === "pending";
  return (
    <>
      <Button
        variant="secondary"
        className="btn-wide"
        disabled={credit === 0n}
        disabledReason="Nothing to withdraw yet. Paid invoices add to this balance."
        loading={busy}
        loadingText="Withdrawing…"
        onClick={() => w.run({ address: contracts.invoiceBook!, abi: invoiceBookAbi as Abi, functionName: "withdraw" })}
      >
        {credit > 0n ? `Withdraw ${formatUsdc(credit)} USDC` : "Withdraw"}
      </Button>
      <WriteStatus state={w.state} run={w.run} successText="Paid out on Ulak L1." />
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
