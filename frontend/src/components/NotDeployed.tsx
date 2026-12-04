import { missingContracts, type ContractName } from "@/config/contracts";
import { l1Client } from "@/lib/clients";
import { Disabled } from "./State";

/** Renders children only when the named contracts have addresses and the L1 RPC is set. */
export function RequireDeployed({ needs, children }: { needs: ContractName[]; children: React.ReactNode }) {
  const missing = missingContracts(...needs);
  if (missing.length) return <Disabled reason={`Not deployed yet: ${missing.join(", ")} has no address in this build.`} />;
  if (!l1Client) return <Disabled reason="The Ulak L1 RPC is not configured (NEXT_PUBLIC_L1_RPC_URL)." />;
  return <>{children}</>;
}
