import { Suspense } from "react";
import { PayInvoice } from "@/components/PayInvoice";
import { LiveReserveStrip } from "@/components/proof/LiveProof";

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
