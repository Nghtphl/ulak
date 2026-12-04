import { RequireDeployed } from "@/components/NotDeployed";
import { SellerDashboard } from "@/components/SellerDashboard";
import { LiveReserveStrip } from "@/components/proof/LiveProof";

export default function SellerPage() {
  return (
    <div className="wrap">
      <RequireDeployed needs={["invoiceBook", "kycGate"]} title="Invoices">
        <SellerDashboard />
      </RequireDeployed>
      <LiveReserveStrip />
    </div>
  );
}
