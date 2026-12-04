import { Suspense } from "react";
import { L1Tx } from "@/components/L1Tx";

export default function L1TxPage({ params }: PageProps<"/l1/tx/[hash]">) {
  return (
    <div className="wrap-narrow txpage" style={{ maxWidth: 760 }}>
      <Suspense fallback={<p data-state="loading">Loading…</p>}>
        {params.then(({ hash }) => (
          <L1Tx hash={hash} />
        ))}
      </Suspense>
    </div>
  );
}
