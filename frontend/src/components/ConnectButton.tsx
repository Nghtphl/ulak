"use client";
import { useConnect, useConnection, useConnectors, useDisconnect } from "wagmi";
import { readableError } from "@/lib/errors";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/** Injected wallets only (EIP-6963 discovery: MetaMask, Core, ...). */
export function ConnectButton() {
  const { address, status } = useConnection();
  const connectors = useConnectors();
  const { connect, isPending, error } = useConnect();
  const { disconnect } = useDisconnect();

  if (status === "connected" && address)
    return (
      <div className="connect" data-state="connected">
        <span className="mono" title={address}>
          {short(address)}
        </span>
        <button type="button" className="btn btn-ghost" onClick={() => disconnect()}>
          Disconnect
        </button>
      </div>
    );

  return (
    <div className="connect" data-state={isPending ? "loading" : "idle"}>
      {connectors.map((c) => (
        <button key={c.uid} type="button" className="btn btn-secondary" disabled={isPending} aria-busy={isPending || undefined} onClick={() => connect({ connector: c })}>
          <span className="spinner" aria-hidden="true" />
          <span>{isPending ? "Connecting…" : connectors.length > 1 ? `Connect ${c.name}` : "Connect wallet"}</span>
        </button>
      ))}
      {error && (
        <p className="err" role="alert">
          {(error as Error).name === "ProviderNotFoundError" ? "No browser wallet found. Install MetaMask or Core." : readableError(error)}
        </p>
      )}
    </div>
  );
}
