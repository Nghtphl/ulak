"use client";
import { useEffect, useRef, useState } from "react";
import { useConnect, useConnection, useConnectors, useDisconnect } from "wagmi";
import { readableError } from "@/lib/errors";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

/**
 * Injected wallets only (EIP-6963 discovery: MetaMask, Core, ...).
 *
 * The first render is always one "Connect wallet" button. The connector list differs between the
 * server (only the generic `injected()` connector) and a browser with wallet extensions (plus one
 * EIP-6963 connector per wallet), so rendering the list directly broke hydration (React #418) and
 * showed "Connect Injected" next to "Connect MetaMask" (son_rotus F-002). The choice is made on
 * click: one discovered wallet is used directly, several are offered by name, none falls back to
 * `window.ethereum`.
 */
export function ConnectButton() {
  const { address, status } = useConnection();
  const connectors = useConnectors();
  const { connect, isPending, error } = useConnect();
  const { disconnect } = useDisconnect();
  const [choosing, setChoosing] = useState(false);
  const firstChoice = useRef<HTMLButtonElement>(null);
  // Connecting swaps "Connect wallet" for "Disconnect" and back, so the focused button unmounts
  // (UM-4). After the user acted here, focus the button that replaced it.
  const box = useRef<HTMLDivElement>(null);
  const acted = useRef(false);
  const connected = status === "connected" && !!address;

  // EIP-6963 wallets are announced with their own id (rdns); the generic connector is "injected".
  const discovered = connectors.filter((c) => c.id !== "injected");
  const generic = connectors.find((c) => c.id === "injected");

  useEffect(() => {
    if (choosing) firstChoice.current?.focus();
  }, [choosing]);

  useEffect(() => {
    if (!acted.current) return;
    acted.current = false;
    // Only if the clicked button is gone (focus on <body>): another ConnectButton on the page (header
    // and pay panel share the wallet state) or the user may already have put focus elsewhere.
    if (!document.activeElement || document.activeElement === document.body) box.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, [connected]);
  // A rejected or failed connect must not leave the flag set for a later, unrelated change.
  const settled = { onError: () => void (acted.current = false) };

  if (connected)
    return (
      <div className="connect" data-state="connected" ref={box}>
        <span className="mono" title={address}>
          {short(address)}
        </span>
        <button type="button" className="btn btn-ghost" onClick={() => {
            acted.current = true;
            disconnect();
          }}>
          Disconnect
        </button>
      </div>
    );

  function start() {
    acted.current = true;
    if (discovered.length > 1) return setChoosing(true);
    const c = discovered[0] ?? generic;
    if (c) connect({ connector: c }, settled);
  }

  return (
    <div className="connect" data-state={isPending ? "loading" : "idle"} ref={box}>
      {choosing && discovered.length > 1 ? (
        <div role="group" aria-label="Choose a wallet" className="connect-choice">
          {discovered.map((c, i) => (
            <button
              key={c.uid}
              ref={i === 0 ? firstChoice : undefined}
              type="button"
              className="btn btn-secondary"
              disabled={isPending}
              aria-busy={isPending || undefined}
              onClick={() => {
                acted.current = true;
                setChoosing(false);
                connect({ connector: c }, settled);
              }}
            >
              <span className="spinner" aria-hidden="true" />
              <span>{c.name}</span>
            </button>
          ))}
        </div>
      ) : (
        <button type="button" className="btn btn-secondary" disabled={isPending} aria-busy={isPending || undefined} onClick={start}>
          <span className="spinner" aria-hidden="true" />
          <span>{isPending ? "Connecting…" : "Connect wallet"}</span>
        </button>
      )}
      {error && (
        <p className="err" role="alert">
          {(error as Error).name === "ProviderNotFoundError" ? "No browser wallet found. Install MetaMask or Core." : readableError(error)}
        </p>
      )}
    </div>
  );
}
