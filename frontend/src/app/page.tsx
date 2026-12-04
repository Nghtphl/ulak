import { PayLookup } from "@/components/PayLookup";
import { ProofGrid } from "@/components/proof/ProofGrid";
import { PROOF_NOT_CONNECTED } from "@/components/proof/proof";
import { ChainBadge } from "@/components/receipt/ChainBadge";
import { Receipt, Rule, Tear } from "@/components/receipt/Receipt";
import { ExampleStamp } from "@/components/receipt/Stamp";
import { Reveal } from "@/components/site/Reveal";

export default function Home() {
  return (
    <div className="paper-bg wrap">
      <section className="hero" aria-labelledby="hero-title">
        <div>
          <h1 id="hero-title">The buyer signs once; Ulak delivers the payment.</h1>
          <p className="lead">
            USDC invoices for exporters. Your buyer abroad pays with one signature and no AVAX. The payment crosses from Avalanche C-Chain to your Ulak L1, where only
            verified businesses can transact.
          </p>
          <PayLookup />
        </div>
        {/* Example data, labelled as such: not a real invoice or transaction. */}
        <figure className="hero-receipt" aria-labelledby="example-label" style={{ margin: 0 }}>
          <Receipt>
            <div className="head">
              <div>
                <div className="sub">Anatolia Textiles Ltd.</div>
                <strong style={{ fontFamily: "var(--font-head)", fontSize: "1.25rem" }}>Invoice #12</strong>
              </div>
              <ExampleStamp label="Paid" />
            </div>
            <Tear />
            <ul className="lines">
              <li>
                <span>Signed by buyer</span>
                <ChainBadge chain="you">No gas</ChainBadge>
              </li>
              <li>
                <span>Submitted</span>
                <ChainBadge chain="c" />
              </li>
              <li>
                <span>Relayed</span>
                <ChainBadge chain="icm" />
              </li>
              <li>
                <span>Recorded</span>
                <ChainBadge chain="l1" />
              </li>
            </ul>
            <Rule />
            <div className="amount-row">
              <span>Total</span>
              <strong>12.00 USDC</strong>
            </div>
          </Receipt>
          <figcaption className="example" id="example-label">
            Example receipt
          </figcaption>
        </figure>
      </section>

      <section className="block" id="how" aria-labelledby="how-title">
        <h2 id="how-title" className="reveal">
          How it works
        </h2>
        <p className="reveal">Four stops. Each one leaves a transaction you can open on an explorer.</p>
        <ol className="steps">
          <li className="reveal">
            <ChainBadge chain="l1" />
            <h3>You issue the invoice</h3>
            <p>Only KYC-verified wallets can send transactions on Ulak L1.</p>
          </li>
          <li className="reveal">
            <ChainBadge chain="c" />
            <h3>Your buyer signs once</h3>
            <p>A USDC authorization in their wallet. No AVAX, no approval, no gas.</p>
          </li>
          <li className="reveal">
            <ChainBadge chain="icm" />
            <h3>Ulak carries it across</h3>
            <p>The payment moves from C-Chain to Ulak L1 through Avalanche&apos;s interchain messaging.</p>
          </li>
          <li className="reveal">
            <ChainBadge chain="l1" />
            <h3>Paid, stamped, exported</h3>
            <p>The invoice is marked paid, you withdraw on Ulak L1, and your accountant downloads a CSV.</p>
          </li>
        </ol>
      </section>

      <section className="block" id="proof" aria-labelledby="proof-title">
        <h2 id="proof-title" className="reveal">
          On-chain proof
        </h2>
        <ProofGrid values={PROOF_NOT_CONNECTED} className="reveal" />
      </section>
      <Reveal />
    </div>
  );
}
