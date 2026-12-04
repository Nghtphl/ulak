import { RequireDeployed } from "@/components/NotDeployed";
import { OpsDashboard } from "@/components/OpsDashboard";

export default function OpsPage() {
  return (
    <>
      <h1>Ops</h1>
      <RequireDeployed needs={["invoiceBook", "kycGate"]}>
        <OpsDashboard />
      </RequireDeployed>
    </>
  );
}
