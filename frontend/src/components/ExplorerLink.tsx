import { explorer } from "@/config/chains";

export function TxLink({ hash, chain }: { hash: string; chain: "fuji" | "l1" }) {
  return (
    <a href={explorer[chain].tx(hash)} target="_blank" rel="noreferrer">
      <code>{hash.slice(0, 10)}…{hash.slice(-8)}</code>
    </a>
  );
}

export function AddressLink({ address, chain }: { address: string; chain: "fuji" | "l1" }) {
  return (
    <a href={explorer[chain].address(address)} target="_blank" rel="noreferrer">
      <code>{address}</code>
    </a>
  );
}
