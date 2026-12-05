import { Suspense } from "react";
import { PayInvoice } from "@/components/PayInvoice";
import { LiveReserveStrip } from "@/components/proof/LiveProof";

import type { Metadata } from "next";

export async function generateMetadata({ params }: PageProps<"/pay/[id]">): Promise<Metadata> {
  const { id } = await params;
  // Only a plain decimal id goes into the title; nothing is read from the chain here.
  return { title: /^\d{1,20}$/.test(id) ? `Pay invoice #${id} · Ulak` : "Pay an invoice · Ulak" };
}

export default function PayPage({ params }: PageProps<"/pay/[id]">) {
  return (
    <div className="paper-bg wrap-narrow">
      <Suspense fallback={<p data-state="loading">Loading…</p>}>
        {params.then(({ id }) => (
          <PayInvoice id={id} />
        ))}
      </Suspense>
      <LiveReserveStrip />
    </div>
  );
}
