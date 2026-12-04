import { RequireDeployed } from "@/components/NotDeployed";
import { OpsDashboard } from "@/components/OpsDashboard";

export default function OpsPage() {
  return (
    <div className="wrap">
      <RequireDeployed needs={["invoiceBook", "kycGate"]} title="Refund queue">
        <OpsDashboard />
      </RequireDeployed>
    </div>
  );
}
