import { explorer } from "@/config/chains";

const shortHex = (h: string) => `${h.slice(0, 8)}…${h.slice(-6)}`;

export function TxLink({ hash, chain, label }: { hash: string; chain: "fuji" | "l1"; label?: string }) {
  return (
    <a href={explorer[chain].tx(hash)} target="_blank" rel="noreferrer" className="mono">
      {label ?? shortHex(hash)} ↗<span className="sr-only"> (opens the {chain === "fuji" ? "C-Chain" : "Ulak L1"} explorer)</span>
    </a>
  );
}

export function AddressLink({ address, chain, short = false }: { address: string; chain: "fuji" | "l1"; short?: boolean }) {
  return (
    <a href={explorer[chain].address(address)} target="_blank" rel="noreferrer" className="mono">
      {short ? shortHex(address) : address}
    </a>
  );
}
