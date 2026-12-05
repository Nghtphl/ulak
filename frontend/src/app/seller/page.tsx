import { RequireDeployed } from "@/components/NotDeployed";
import { SellerDashboard } from "@/components/SellerDashboard";
import { LiveReserveStrip } from "@/components/proof/LiveProof";

import type { Metadata } from "next";

export const metadata: Metadata = { title: "Your invoices · Ulak" };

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
