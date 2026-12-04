/** KYC state of an address on the Ulak KycGate. `undefined` = still reading. */
export function KycBadge({ verified }: { verified: boolean | undefined }) {
  const kyc = verified === undefined ? "unknown" : verified ? "yes" : "no";
  return (
    <span className="kyc" data-kyc={kyc}>
      {verified === undefined ? "Checking KYC…" : verified ? "KYC verified" : "Not KYC-verified"}
    </span>
  );
}
