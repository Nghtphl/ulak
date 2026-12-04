import { RequireDeployed } from "@/components/NotDeployed";
import { SellerDashboard } from "@/components/SellerDashboard";
import { ReserveStrip } from "@/components/proof/ReserveStrip";
import { PROOF_NOT_CONNECTED } from "@/components/proof/proof";

export default function SellerPage() {
  return (
    <div className="wrap">
      <RequireDeployed needs={["invoiceBook", "kycGate"]} title="Invoices">
        <SellerDashboard />
      </RequireDeployed>
      <ReserveStrip values={PROOF_NOT_CONNECTED} />
    </div>
  );
}
