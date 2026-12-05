"use client";
import { usdc } from "./format";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useConnection } from "wagmi";
import { usdcAbi } from "@/abi/external";
import { FUJI_CHAIN_ID } from "@/config/chains";
import { FUJI_USDC, MAX_PAYMENT_USDC6, contracts, payTarget } from "@/config/contracts";
import { parseUsdc, unpayableRest } from "@/lib/amount";
import { getBridge } from "@/lib/bridge";
import { fujiClient, l1Client } from "@/lib/clients";
import { deliveryText, readDeliverySeconds } from "@/lib/delivery-time";
import { getInvoice, isVerified } from "@/lib/data";
import { readUsdcDomain } from "@/lib/domain";
import { isUserRejection, rawError } from "@/lib/errors";
import { isPayable, remainingUsdc6, statusName } from "@/lib/invoice";
import type { Stage } from "@/lib/journey";
import { SIGNATURE_TTL_SECONDS, buildAuthorization, nonceFor, payeeOf, randomSalt, typedData } from "@/lib/pay";
import { decodeRef } from "@/lib/ref";
import { normalizeSignature } from "@/lib/signature";
import { walletOn } from "@/lib/wallet-client";
import { useJourney } from "@/hooks/useJourney";
import { ConnectButton } from "./ConnectButton";
import { requestPayFocus } from "./site/SiteHeader";
import { AddressLink } from "./ExplorerLink";
import { AmountInput } from "./form/AmountInput";
import { Button } from "./form/Button";
import { KycBadge } from "./form/KycBadge";
import { SigningSummary } from "./form/SigningSummary";
import { ChainBadge } from "./receipt/ChainBadge";
import { Journey } from "./receipt/Journey";
import { FailedOutcome, Outcome } from "./receipt/Outcome";
import { Receipt, Rule, Tear } from "./receipt/Receipt";
import { Stamp } from "./receipt/Stamp";
import { Disabled, ErrorBox, Loading } from "./State";

const bridgeStatus = getBridge();
const target = payTarget();

export function PayInvoice({ id }: { id: string }) {
  if (!/^\d{1,20}$/.test(id)) return <NotFound text="This is not a valid invoice number." />;
  const off = !bridgeStatus.ok ? bridgeStatus.reason : !target.ok ? target.reason : !contracts.kycGate || !l1Client ? "Not deployed yet: KycGate address is missing." : null;
  if (off)
    return (
      <>
        <h1>Pay invoice #{id}</h1>
        <Disabled reason={off} />
      </>
    );
  return <PayInvoiceReady id={BigInt(id)} idText={id} />;
}

function NotFound({ text }: { text: string }) {
  return (
    <Receipt className="notfound">
      <h1>Invoice not found</h1>
      <p className="sub">{text}</p>
      <Link className="btn btn-secondary" href="/#pay" onClick={requestPayFocus}>
        Try another invoice
      </Link>
    </Receipt>
  );
}

function PayInvoiceReady({ id, idText }: { id: bigint; idText: string }) {
  const bridge = bridgeStatus.ok ? bridgeStatus.bridge : null;
  const l1 = l1Client!;
  const book = contracts.invoiceBook!;
  const kycGate = contracts.kycGate!;
  const { address, connector, status } = useConnection();
  const { state, dispatch, fail, reset, notice } = useJourney(idText, bridge);
  const [amountText, setAmountText] = useState<string | null>(null);

  // The reducer does not keep where a failure happened; the receipt needs it to mark the right line.
  // Failures after submission (C-Chain revert, no message) are placed from the tx hash instead.
  const [failedAt, setFailedAt] = useState<Stage | undefined>(undefined);

  const delivery = useQuery({
    queryKey: ["delivery", state.txHash, state.outcome?.l1TxHash],
    queryFn: () => readDeliverySeconds(fujiClient, l1, state.txHash!, state.outcome!.l1TxHash),
    enabled: state.stage === "recorded" && !!state.txHash && !!state.outcome?.l1TxHash,
    staleTime: Infinity,
    retry: 1,
  });
  const invoice = useQuery({ queryKey: ["invoice", idText], queryFn: () => getInvoice(l1, book, id), refetchInterval: state.stage === "recorded" ? false : 15_000 });
  const inv = invoice.data;
  const sellerKyc = useQuery({ queryKey: ["kyc", inv?.seller], queryFn: () => isVerified(l1, kycGate, inv!.seller), enabled: !!inv && inv.status !== 0 });
  const buyerKyc = useQuery({ queryKey: ["kyc", address], queryFn: () => isVerified(l1, kycGate, address!), enabled: !!address });
  const balance = useQuery({
    queryKey: ["usdc", address],
    queryFn: () => fujiClient.readContract({ address: FUJI_USDC, abi: usdcAbi, functionName: "balanceOf", args: [address!] }),
    enabled: !!address,
  });

  // Focus follows the panel that replaces the one the user acted in (F-015): "Sign & pay" (also
  // from a failed receipt, and "Pay the remaining") unmounts the focused button for the receipt;
  // "Try again", "start over" and a rejected signature bring the pay panel back. A user action
  // names the target; it is focused once it exists and only if the focused element was removed
  // (focus on <body>), so a receipt resumed from ?tx= or a user who moved on is left alone.
  const want = useRef<"journey" | "pay" | null>(null);
  const journeyTitle = useRef<HTMLHeadingElement>(null);
  const payTitle = useRef<HTMLHeadingElement>(null);
  const closedPanel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!want.current) return;
    const el = want.current === "journey" ? journeyTitle.current : (closedPanel.current ?? payTitle.current);
    if (!el) return;
    want.current = null;
    if (!document.activeElement || document.activeElement === document.body) el.focus();
  });
  const journeyShown = state.stage !== "idle" && state.stage !== "rejected";
  const restart = () => {
    want.current = "pay";
    reset();
  };

  // Once the L1 outcome arrives, read the invoice again so the stamp and balance are current.
  const { refetch } = invoice;
  useEffect(() => {
    if (state.stage === "recorded") void refetch();
  }, [state.stage, refetch]);

  const remaining = inv ? remainingUsdc6(inv) : 0n;
  const text = amountText ?? (inv ? usdc(remaining) : "");
  // Same cap as /api/pay: the open balance, and at most MAX_PAYMENT_USDC6 per payment.
  const cap = remaining > 0n && remaining < MAX_PAYMENT_USDC6 ? remaining : MAX_PAYMENT_USDC6;
  const amount = useMemo(() => {
    const r = parseUsdc(text, { max: cap });
    // Partial payments must not leave an unpayable remainder (F-007); the API refuses it too.
    const rest = r.ok ? unpayableRest(r.value, remaining) : null;
    return rest ? ({ ok: false, error: rest } as const) : r;
  }, [text, cap, remaining]);

  // The page keeps its heading while the invoice loads or cannot be read.
  if (invoice.isPending)
    return (
      <>
        <h1>Invoice #{idText}</h1>
        <div className="panel">
          <Loading what="the invoice from Ulak L1" />
        </div>
      </>
    );
  if (invoice.isError)
    return (
      <>
        <h1>Invoice #{idText}</h1>
        <ErrorBox message="Could not read the invoice on Ulak L1." raw={rawError(invoice.error)}>
          <button type="button" className="btn btn-secondary" onClick={() => invoice.refetch()}>
            Retry
          </button>
        </ErrorBox>
      </>
    );
  if (!inv || inv.status === 0) return <NotFound text="There is no invoice with this number on Ulak L1. Check the link your seller sent." />;

  const busy = state.stage === "signing" || state.stage === "signed";
  const tracking = state.stage !== "idle" && state.stage !== "rejected" && state.stage !== "failed";
  const blocker = !isPayable(inv)
    ? `The invoice is ${statusName(inv.status)}.`
    : sellerKyc.data === false
      ? "The seller is not KYC-verified, so Ulak cannot take payments for this invoice yet."
      : status !== "connected"
        ? "Connect a wallet to pay."
        : buyerKyc.data === false
          ? "Your wallet is not KYC-verified on Ulak, so paying is disabled."
          : !amount.ok
            ? "Fix the amount first."
            : balance.data !== undefined && balance.data < amount.value
              ? `Your Fuji USDC balance (${usdc(balance.data)}) is too low.`
              : null;

  async function signAndPay(override?: bigint) {
    const value = override ?? (amount.ok ? amount.value : null);
    if (value === null || !connector || !address || !bridge || !inv || !target.ok) return;
    setFailedAt(undefined);
    want.current = "journey";
    dispatch({ type: "SIGN_REQUESTED" });
    let payment;
    try {
      const wallet = await walletOn(connector, FUJI_CHAIN_ID); // EIP-712 chainId is 43113
      const domain = await readUsdcDomain(fujiClient, FUJI_USDC);
      const salt = randomSalt();
      const nonce = nonceFor(target.target, { invoiceId: id, seller: inv.seller, amountUsdc6: value, salt });
      const auth = buildAuthorization({
        buyer: wallet.account.address,
        payee: payeeOf(target.target),
        amountUsdc6: value,
        nonce,
        nowSeconds: BigInt(Math.floor(Date.now() / 1000)),
      });
      // Core returns v as 0/1 (or a 64-byte compact signature); USDC only takes v = 27/28.
      const signature = normalizeSignature(await wallet.signTypedData({ account: wallet.account.address, ...typedData(domain, auth) }));
      payment = {
        invoiceId: idText,
        seller: inv.seller,
        salt,
        from: auth.from,
        value: auth.value.toString(),
        validAfter: auth.validAfter.toString(),
        validBefore: auth.validBefore.toString(),
        nonce,
        signature,
      };
    } catch (err) {
      if (isUserRejection(err)) {
        want.current = "pay";
        return dispatch({ type: "SIGN_REJECTED" });
      }
      setFailedAt("signing");
      return fail(err);
    }
    dispatch({ type: "SIGNED" });
    try {
      const { txHash } = await bridge.submit(payment);
      dispatch({ type: "SUBMITTED", txHash });
    } catch (err) {
      setFailedAt("signed");
      fail(err);
    }
  }

  // Open balance after this payment, from the L1 event (the invoice read may lag behind it).
  const o = state.outcome;
  // A resumed older payment (?tx=) can be followed by later ones, so take the smaller of the
  // balance right after this payment and the invoice's current balance.
  const afterEvent = o?.kind === "applied" ? (inv.amountUsdc6 > o.applied.paidUsdc6 ? inv.amountUsdc6 - o.applied.paidUsdc6 : 0n) : remaining;
  const remainingAfter = afterEvent < remaining ? afterEvent : remaining;
  const ref = decodeRef(inv.ref);
  const closed = !isPayable(inv);
  const showJourney = journeyShown;

  return (
    <>
      <Receipt as="section" className="inv-receipt" aria-labelledby="inv-title">
        <div className="top">
          <p className="from">
            From <AddressLink address={inv.seller} chain="l1" short />
            <br />
            <KycBadge verified={sellerKyc.data} />
          </p>
          <Stamp status={inv.status} />
        </div>
        <h1 id="inv-title">Invoice #{idText}</h1>
        <p className="due">
          {usdc(remaining)} <small>USDC due</small>
        </p>
        <Tear />
        <dl className="meta">
          <dt>Total</dt>
          <dd className="num">{usdc(inv.amountUsdc6)} USDC</dd>
          <dt>Paid so far</dt>
          <dd className="num">{usdc(inv.paidUsdc6)} USDC</dd>
          <dt>Reference</dt>
          <dd className="mono">{ref || "—"}</dd>
          <dt>Issued on</dt>
          <dd>
            <ChainBadge chain="l1" />
          </dd>
        </dl>
        <Rule />
        <p className="pitch">You sign once. Ulak delivers the payment.</p>
      </Receipt>

      {notice && (
        <div className="note warn" role="status">
          <p>{notice}</p>
        </div>
      )}

      {closed && !tracking && (
        <section ref={closedPanel} tabIndex={-1} className="panel pay-panel" aria-label="Invoice closed">
          {inv.status === 3 ? (
            <p>
              <strong>This invoice is paid.</strong> Nothing more is due. Keep this link as your receipt.
            </p>
          ) : (
            <p>
              <strong>This invoice was cancelled by the seller.</strong> It cannot be paid.
            </p>
          )}
        </section>
      )}

      {!closed && !tracking && (
        <section className="panel pay-panel" aria-labelledby="pay-title">
          <h2 id="pay-title" ref={payTitle} tabIndex={-1}>
            Pay with USDC
          </h2>
          <div className="wallet-row">
            <ConnectButton />
            {address && <KycBadge verified={buyerKyc.data} />}
            {address && balance.data !== undefined && <span className="sub num">Fuji USDC {usdc(balance.data)}</span>}
          </div>
          {buyerKyc.data === false && (
            <div className="note warn" role="alert">
              <strong>This wallet is not KYC-verified on Ulak.</strong>
              <p>Ulak refuses payments from unverified wallets before any USDC moves. Ask the seller to have this wallet verified, or pay from a verified one.</p>
            </div>
          )}
          {sellerKyc.data === false && (
            <div className="note warn" role="alert">
              <strong>The seller is not KYC-verified.</strong>
              <p>Ulak refuses payments to this invoice until the seller is verified again.</p>
            </div>
          )}
          <AmountInput
            id="amount"
            label="Amount to pay"
            value={text}
            onChange={setAmountText}
            disabled={busy}
            error={text && !amount.ok ? amount.error : null}
            hint={amount.ok && amount.value < remaining ? `Partial payment. ${usdc(remaining - amount.value)} USDC will still be due.` : null}
          />
          <SigningSummary
            amount={amount.ok ? usdc(amount.value) : null}
            to={target.ok ? payeeOf(target.target) : contracts.payRouter!}
            toName={target.ok && target.target.mode === "oneway" ? "UlakGateway" : "PayRouter"}
            validMinutes={Number(SIGNATURE_TTL_SECONDS / 60n)} />
          {target.ok && target.target.mode === "oneway" && (
            <p className="sub" style={{ margin: "0 0 1rem" }}>
              The USDC is locked on C-Chain and the same amount is paid to the invoice on Ulak L1.
            </p>
          )}
          <Button
            variant="primary"
            className="btn-wide"
            onClick={() => signAndPay()}
            disabled={!!blocker}
            disabledReason={blocker}
            loading={busy}
            loadingText="Waiting for your signature…"
          >
            Sign &amp; pay {amount.ok ? `${usdc(amount.value)} USDC` : ""}
          </Button>
          {state.stage === "rejected" && (
            <p className="status" data-tone="warn" role="status">
              You cancelled the signature in your wallet. Nothing was sent and nothing was charged.
            </p>
          )}
        </section>
      )}

      {showJourney && (
        <Receipt as="section" className="receipt-out" aria-labelledby="journey-title" aria-live="polite">
          <h2 id="journey-title" ref={journeyTitle} tabIndex={-1}>
            Payment receipt
          </h2>
          <p className="sub" style={{ margin: ".2rem 0 0" }}>
            Each stop links to its transaction.
          </p>
          <Tear />
          <Journey state={state} lastProgress={state.stage === "failed" ? failedAt : undefined} />
          {o && (
            <Outcome
              key={o.l1TxHash}
              outcome={o}
              invoiceId={idText}
              remainingUsdc6={remainingAfter}
              onPayRemaining={() => {
                reset();
                setAmountText(null);
                void signAndPay(remainingAfter);
              }}
              onPayDifferent={() => {
                restart();
                setAmountText(usdc(remainingAfter));
              }}
            />
          )}
          {/* A way out (F-005): a hash that never mines, or an outcome that applied nothing, must not
              hide the pay panel for good. Not offered while a real payment is still bridging. */}
          {(state.stage === "timeout" ? state.timedOutIn === "submitted" : o && o.kind !== "applied") && (
            <p className="actions">
              <button type="button" className="btn btn-ghost" onClick={restart}>
                {state.stage === "timeout" ? "This is not my payment: start over" : "Close this receipt and pay again"}
              </button>
            </p>
          )}
          {delivery.data != null && (
            <p className="sub" data-state="delivery">
              Delivered in {deliveryText(delivery.data)}, from the Fuji block to the Ulak L1 block (their own block times).
            </p>
          )}
          {state.stage === "failed" && (
            <FailedOutcome
              error={state.error}
              onRetry={restart}
            />
          )}
        </Receipt>
      )}
    </>
  );
}
