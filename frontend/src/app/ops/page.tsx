import { RequireDeployed } from "@/components/NotDeployed";
import { OpsDashboard } from "@/components/OpsDashboard";

import type { Metadata } from "next";

export const metadata: Metadata = { title: "Refund queue · Ulak" };

export default function OpsPage() {
  return (
    <div className="wrap">
      <RequireDeployed needs={["invoiceBook", "kycGate"]} title="Refund queue">
        <OpsDashboard />
      </RequireDeployed>
    </div>
  );
}
