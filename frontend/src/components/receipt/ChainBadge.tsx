export type Chain = "you" | "c" | "icm" | "l1";

const LABEL: Record<Chain, string> = { you: "Your wallet", c: "C-Chain", icm: "Avalanche ICM", l1: "Ulak L1" };

/** The text is always written out: colour alone never carries the meaning. */
export function ChainBadge({ chain, children }: { chain: Chain; children?: React.ReactNode }) {
  return (
    <span className="chainbadge" data-chain={chain}>
      {children ?? LABEL[chain]}
    </span>
  );
}
