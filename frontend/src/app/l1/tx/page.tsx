import type { Metadata } from "next";
import Link from "next/link";
import { L1TxLookup } from "@/components/L1TxLookup";
import { ChainBadge } from "@/components/receipt/ChainBadge";
import { L1_CHAIN_ID } from "@/config/chains";

export const metadata: Metadata = { title: "Ulak L1 transactions · Ulak" };

// The explorer address in hackathon.json (l1.explorer) points here: paste a hash, open its page.
export default function L1TxIndexPage() {
  return (
    <div className="wrap-narrow txpage" style={{ maxWidth: 760 }}>
      <p className="sub">
        <ChainBadge chain="l1" /> chain {L1_CHAIN_ID}
      </p>
      <h1>Ulak L1 transactions</h1>
      <p className="sub">
        Each page reads the receipt straight from the public Ulak L1 RPC and decodes Ulak&apos;s events. Every
        Ulak L1 link in the app opens one, for example the last step of a <Link href="/pay/1">paid invoice</Link>.
      </p>
      <L1TxLookup />
    </div>
  );
}
