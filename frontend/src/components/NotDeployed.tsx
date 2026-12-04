import { missingContracts, type ContractName } from "@/config/contracts";
import { l1Client } from "@/lib/clients";
import { Disabled } from "./State";

/** Renders children only (else the page title and the reason) when the named contracts have addresses and the L1 RPC is set. */
export function RequireDeployed({ needs, title, children }: { needs: ContractName[]; title: string; children: React.ReactNode }) {
  const missing = missingContracts(...needs);
  const reason = missing.length
    ? `Not deployed yet: ${missing.join(", ")} has no address in this build.`
    : !l1Client
      ? "The Ulak L1 RPC is not configured (NEXT_PUBLIC_L1_RPC_URL)."
      : null;
  if (reason)
    return (
      <>
        <div className="titlebar">
          <h1>{title}</h1>
        </div>
        <Disabled reason={reason} />
      </>
    );
  return <>{children}</>;
}
