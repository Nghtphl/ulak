"use client";
import { useConnect, useConnection, useConnectors, useDisconnect } from "wagmi";
import { readableError } from "@/lib/errors";

/** Injected wallets only (EIP-6963 discovery: MetaMask, Core, ...). */
export function ConnectButton() {
  const { address, status, chainId } = useConnection();
  const connectors = useConnectors();
  const { connect, isPending, error } = useConnect();
  const { disconnect } = useDisconnect();

  if (status === "connected")
    return (
      <div data-state="connected">
        <code>{address}</code> (chain {chainId}) <button onClick={() => disconnect()}>Disconnect</button>
      </div>
    );

  return (
    <div data-state={isPending ? "loading" : "idle"}>
      {connectors.map((c) => (
        <button key={c.uid} disabled={isPending} onClick={() => connect({ connector: c })}>
          Connect {c.name}
        </button>
      ))}
      {error && (
        <p data-state="error">
          {(error as Error).name === "ProviderNotFoundError" ? "No browser wallet found. Install MetaMask or Core." : readableError(error)}
        </p>
      )}
    </div>
  );
}
