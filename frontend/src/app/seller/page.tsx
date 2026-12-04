import { RequireDeployed } from "@/components/NotDeployed";
import { SellerDashboard } from "@/components/SellerDashboard";

export default function SellerPage() {
  return (
    <>
      <h1>Seller</h1>
      <RequireDeployed needs={["invoiceBook", "kycGate"]}>
        <SellerDashboard />
      </RequireDeployed>
    </>
  );
}
