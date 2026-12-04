import { Suspense } from "react";
import { PayInvoice } from "@/components/PayInvoice";

export default function PayPage({ params }: PageProps<"/pay/[id]">) {
  return (
    <>
      <h1>Pay an invoice</h1>
      <Suspense fallback={<p data-state="loading">Loading...</p>}>
        {params.then(({ id }) => (
          <PayInvoice id={id} />
        ))}
      </Suspense>
    </>
  );
}
