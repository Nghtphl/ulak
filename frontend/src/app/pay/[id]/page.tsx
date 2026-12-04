import { Suspense } from "react";
import { PayInvoice } from "@/components/PayInvoice";
import { ReserveStrip } from "@/components/proof/ReserveStrip";
import { PROOF_NOT_CONNECTED } from "@/components/proof/proof";

export default function PayPage({ params }: PageProps<"/pay/[id]">) {
  return (
    <div className="paper-bg wrap-narrow">
      <Suspense fallback={<p data-state="loading">Loading…</p>}>
        {params.then(({ id }) => (
          <PayInvoice id={id} />
        ))}
      </Suspense>
      <ReserveStrip values={PROOF_NOT_CONNECTED} />
    </div>
  );
}
