import Link from "next/link";
import { explorer } from "@/config/chains";
import { CopyButton } from "./CopyButton";

const shortHex = (h: string) => `${h.slice(0, 8)}…${h.slice(-6)}`;

/** C-Chain txs open Snowtrace; Ulak L1 txs open our /l1/tx page (read from the L1 RPC). */
export function TxLink({ hash, chain, label }: { hash: string; chain: "fuji" | "l1"; label?: string }) {
  if (chain === "l1")
    return (
      <Link href={explorer.l1.tx(hash)} className="mono">
        {label ?? shortHex(hash)} ↗<span className="sr-only"> (Ulak L1 transaction)</span>
      </Link>
    );
  return (
    <a href={explorer.fuji.tx(hash)} target="_blank" rel="noreferrer" className="mono">
      {label ?? shortHex(hash)} ↗<span className="sr-only"> (opens the C-Chain explorer)</span>
    </a>
  );
}

/** C-Chain addresses link to Snowtrace. Ulak L1 has no public explorer page, so: text + copy. */
export function AddressLink({ address, chain, short = false }: { address: string; chain: "fuji" | "l1"; short?: boolean }) {
  if (chain === "l1")
    return (
      <span className="addr">
        <span className="mono" title={address}>
          {short ? shortHex(address) : address}
        </span>
        <CopyButton text={address} what="address" />
      </span>
    );
  return (
    <a href={explorer.fuji.address(address)} target="_blank" rel="noreferrer" className="mono">
      {short ? shortHex(address) : address}
    </a>
  );
}
