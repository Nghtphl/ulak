"use client";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useConnection } from "wagmi";
import { usdcAbi } from "@/abi/external";
import { FUJI_CHAIN_ID } from "@/config/chains";
import { FUJI_USDC, MAX_PAYMENT_USDC6, contracts, payTarget } from "@/config/contracts";
import { formatUsdc, parseUsdc } from "@/lib/amount";
import { getBridge } from "@/lib/bridge";
import { fujiClient, l1Client } from "@/lib/clients";
import { getInvoice, isVerified } from "@/lib/data";
import { readUsdcDomain } from "@/lib/domain";
import { isUserRejection, rawError } from "@/lib/errors";
import { isPayable, remainingUsdc6, statusName } from "@/lib/invoice";
import { describe, isTerminal } from "@/lib/journey";
import { buildAuthorization, nonceFor, payeeOf, randomSalt, typedData } from "@/lib/pay";
import { decodeRef } from "@/lib/ref";
import { walletOn } from "@/lib/wallet-client";
import { useJourney } from "@/hooks/useJourney";
import { AddressLink, TxLink } from "./ExplorerLink";
import { Disabled, ErrorBox, Loading } from "./State";

const bridgeStatus = getBridge();
const target = payTarget();

export function PayInvoice({ id }: { id: string }) {
  if (!/^\d{1,20}$/.test(id)) return <ErrorBox message="This is not a valid invoice number." />;
  if (!bridgeStatus.ok) return <Disabled reason={bridgeStatus.reason} />;
  if (!target.ok) return <Disabled reason={target.reason} />;
  if (!contracts.kycGate || !l1Client) return <Disabled reason="Not deployed yet: KycGate address is missing." />;
  return <PayInvoiceReady id={BigInt(id)} idText={id} />;
}

function PayInvoiceReady({ id, idText }: { id: bigint; idText: string }) {
  const bridge = bridgeStatus.ok ? bridgeStatus.bridge : null;
  const l1 = l1Client!;
  const book = contracts.invoiceBook!;
  const kycGate = contracts.kycGate!;
  const { address, connector, status } = useConnection();
  const { state, dispatch, fail, reset } = useJourney(idText, bridge);
  const [amountText, setAmountText] = useState<string | null>(null);

  const invoice = useQuery({ queryKey: ["invoice", idText], queryFn: () => getInvoice(l1, book, id), refetchInterval: state.stage === "recorded" ? false : 15_000 });
  const inv = invoice.data;
  const sellerKyc = useQuery({ queryKey: ["kyc", inv?.seller], queryFn: () => isVerified(l1, kycGate, inv!.seller), enabled: !!inv && inv.status !== 0 });
  const buyerKyc = useQuery({ queryKey: ["kyc", address], queryFn: () => isVerified(l1, kycGate, address!), enabled: !!address });
  const balance = useQuery({
    queryKey: ["usdc", address],
    queryFn: () => fujiClient.readContract({ address: FUJI_USDC, abi: usdcAbi, functionName: "balanceOf", args: [address!] }),
    enabled: !!address,
  });

  const remaining = inv ? remainingUsdc6(inv) : 0n;
  const text = amountText ?? (inv ? formatUsdc(remaining) : "");
  // Same cap as /api/pay: the open balance, and at most MAX_PAYMENT_USDC6 per payment.
  const cap = remaining > 0n && remaining < MAX_PAYMENT_USDC6 ? remaining : MAX_PAYMENT_USDC6;
  const amount = useMemo(() => parseUsdc(text, { max: cap }), [text, cap]);

  if (invoice.isPending) return <Loading what="the invoice" />;
  if (invoice.isError) return <ErrorBox message="Could not read the invoice on the Ulak L1." raw={rawError(invoice.error)} />;
  if (!inv || inv.status === 0) return <ErrorBox message={`Invoice ${idText} does not exist.`} />;

  const busy = state.stage === "signing" || state.stage === "signed";
  const tracking = state.stage !== "idle" && state.stage !== "rejected" && state.stage !== "failed";
  const blocker = !isPayable(inv)
    ? `The invoice is ${statusName(inv.status)}.`
    : sellerKyc.data === false
      ? "The seller is not KYC-verified."
      : status !== "connected"
        ? "Connect your wallet."
        : buyerKyc.data === false
          ? "Your address is not KYC-verified on Ulak. Payments from it would be refunded, so paying is disabled."
          : !amount.ok
            ? amount.error
            : balance.data !== undefined && balance.data < amount.value
              ? `Your Fuji USDC balance (${formatUsdc(balance.data)}) is too low.`
              : null;

  async function signAndPay() {
    if (!amount.ok || !connector || !address || !bridge || !inv || !target.ok) return;
    dispatch({ type: "SIGN_REQUESTED" });
    let payment;
    try {
      const wallet = await walletOn(connector, FUJI_CHAIN_ID); // EIP-712 chainId is 43113
      const domain = await readUsdcDomain(fujiClient, FUJI_USDC);
      const salt = randomSalt();
      const nonce = nonceFor(target.target, { invoiceId: id, seller: inv.seller, amountUsdc6: amount.value, salt });
      const auth = buildAuthorization({
        buyer: wallet.account.address,
        payee: payeeOf(target.target),
        amountUsdc6: amount.value,
        nonce,
        nowSeconds: BigInt(Math.floor(Date.now() / 1000)),
      });
      const signature = await wallet.signTypedData({ account: wallet.account.address, ...typedData(domain, auth) });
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
      return isUserRejection(err) ? dispatch({ type: "SIGN_REJECTED" }) : fail(err);
    }
    dispatch({ type: "SIGNED" });
    try {
      const { txHash } = await bridge.submit(payment);
      dispatch({ type: "SUBMITTED", txHash });
    } catch (err) {
      fail(err);
    }
  }

  return (
    <>
      <section>
        <h2>Invoice {idText}</h2>
        <dl>
          <dt>Reference</dt>
          <dd>{decodeRef(inv.ref) || "—"}</dd>
          <dt>Seller</dt>
          <dd>
            <AddressLink address={inv.seller} chain="l1" /> ({sellerKyc.data === undefined ? "checking KYC" : sellerKyc.data ? "KYC verified" : "not KYC-verified"})
          </dd>
          <dt>Amount</dt>
          <dd>{formatUsdc(inv.amountUsdc6)} USDC</dd>
          <dt>Paid</dt>
          <dd>{formatUsdc(inv.paidUsdc6)} USDC</dd>
          <dt>Open balance</dt>
          <dd>{formatUsdc(remaining)} USDC</dd>
          <dt>Status</dt>
          <dd>{statusName(inv.status)}</dd>
        </dl>
      </section>

      {!tracking && (
        <section>
          <h2>Pay</h2>
          {address && (
            <p>
              Paying from <code>{address}</code>: {buyerKyc.data === undefined ? "checking KYC" : buyerKyc.data ? "KYC verified" : "not KYC-verified"}; Fuji USDC{" "}
              {balance.data === undefined ? "…" : formatUsdc(balance.data)}
            </p>
          )}
          <label>
            Amount (USDC){" "}
            <input inputMode="decimal" value={text} onChange={(e) => setAmountText(e.target.value)} disabled={busy} aria-invalid={!amount.ok} />
          </label>
          <p>
            {target.ok && target.target.mode === "oneway"
              ? "You sign a USDC authorization on Fuji C-Chain (no gas). Ulak sends it: the USDC is locked on C-Chain and the same amount is paid to the invoice on the Ulak L1."
              : "You sign a USDC authorization on Fuji C-Chain (no gas). Ulak sends it and bridges the USDC to the invoice."}
          </p>
          <button onClick={signAndPay} disabled={!!blocker || busy}>
            {busy ? "Waiting for the wallet..." : "Sign & pay"}
          </button>
          {blocker && <p data-state="disabled">{blocker}</p>}
        </section>
      )}

      {state.stage !== "idle" && (
        <section aria-live="polite">
          <h2>Payment</h2>
          <ol>
            {(["signed", "submitted", "relayed", "recorded"] as const).map((s) => (
              <li key={s} data-done={isDone(state.stage === "timeout" ? state.timedOutIn! : state.stage, s)}>
                {s}
              </li>
            ))}
          </ol>
          <p data-state={state.stage === "failed" || state.stage === "rejected" ? "error" : state.stage === "recorded" ? "success" : "loading"}>
            {describe(state, bridge?.refundsDeliverable ?? false)}
          </p>
          {state.txHash && (
            <p>
              Fuji tx: <TxLink hash={state.txHash} chain="fuji" />
            </p>
          )}
          {state.messageId && (
            <p>
              Teleporter message: <code>{state.messageId}</code>
            </p>
          )}
          {state.outcome && (
            <p>
              L1 tx: <TxLink hash={state.outcome.l1TxHash} chain="l1" />
            </p>
          )}
          {(isTerminal(state) || state.stage === "timeout") && <button onClick={reset}>{state.stage === "recorded" ? "Make another payment" : "Start over"}</button>}
        </section>
      )}
    </>
  );
}

const ORDER = ["signing", "signed", "submitted", "relayed", "recorded"];
function isDone(current: string, step: string) {
  const c = ORDER.indexOf(current);
  return c >= 0 && c >= ORDER.indexOf(step);
}

