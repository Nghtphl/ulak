"use client";
import { useQuery } from "@tanstack/react-query";
import { decodeEventLog, parseAbiItem, type Abi, type Hex, type Log } from "viem";
import { invoiceBookAbi } from "@/abi/invoiceBook";
import { kycGateAbi } from "@/abi/kycGate";
import { teleporterAbi } from "@/abi/external";
import { ulakMinterAbi } from "@/abi/ulakMinter";
import { L1_CHAIN_ID, explorer } from "@/config/chains";
import { publicEnv } from "@/config/env";
import { l1Client } from "@/lib/clients";
import { rawError } from "@/lib/errors";
import { readReceipt } from "@/lib/receipt";
import { CopyButton } from "./CopyButton";
import { ChainBadge } from "./receipt/ChainBadge";
import { Disabled, ErrorBox, Loading } from "./State";

const nativeMinterAbi = [parseAbiItem("event NativeCoinMinted(address indexed sender, address indexed recipient, uint256 amount)")];
// Emitted once, by the first Teleporter call on a chain (not in our ABI file, which has only what the app reads).
const teleporterInitAbi = [parseAbiItem("event BlockchainIDInitialized(bytes32 indexed blockchainID)")];
const ABIS: Abi[] = [invoiceBookAbi as Abi, ulakMinterAbi as Abi, teleporterAbi as Abi, teleporterInitAbi as Abi, kycGateAbi as Abi, nativeMinterAbi as Abi];

/** Event values as text; structs (e.g. a Teleporter message) as JSON with bigints as strings. */
const show = (v: unknown): string =>
  typeof v === "bigint" ? v.toString() : v !== null && typeof v === "object" ? JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x), 1) : String(v);

function decode(log: Log): { name: string; args: [string, string][] } | null {
  for (const abi of ABIS) {
    try {
      const e = decodeEventLog({ abi, topics: log.topics, data: log.data });
      const args = Object.entries((e.args ?? {}) as Record<string, unknown>).map(([k, v]) => [k, show(v)] as [string, string]);
      return { name: e.eventName ?? "?", args };
    } catch {}
  }
  return null;
}

const curl = (hash: string) =>
  `curl -s -X POST -H 'content-type: application/json' --data '{"jsonrpc":"2.0","id":1,"method":"eth_getTransactionReceipt","params":["${hash}"]}' ${publicEnv.l1RpcUrl}`;

/**
 * Ulak L1 transaction page. The public explorer cannot show this chain to every visitor, so this
 * page reads the receipt straight from the L1 RPC and decodes Ulak's own events.
 */
export function L1Tx({ hash }: { hash: string }) {
  const valid = /^0x[0-9a-fA-F]{64}$/.test(hash);
  const q = useQuery({
    queryKey: ["l1tx", hash],
    enabled: valid && !!l1Client,
    queryFn: async () => {
      const l1 = l1Client!;
      const receipt = await readReceipt(l1, hash as Hex);
      if (!receipt) return null;
      const block = await l1.getBlock({ blockNumber: receipt.blockNumber });
      return { receipt, timestamp: block.timestamp };
    },
  });

  const head = (
    <>
      <p className="sub" style={{ margin: 0 }}>
        <ChainBadge chain="l1" /> transaction · chain {L1_CHAIN_ID}
      </p>
      <h1>Ulak L1 transaction</h1>
      <p className="hash">
        <code>{hash}</code>
        {valid && <CopyButton text={hash} what="transaction hash" label="Copy hash" />}
      </p>
    </>
  );

  if (!valid)
    return (
      <>
        {head}
        <ErrorBox message="This is not a transaction hash (0x followed by 64 hex characters)." />
      </>
    );
  if (!l1Client)
    return (
      <>
        {head}
        <Disabled reason="The Ulak L1 RPC is not configured (NEXT_PUBLIC_L1_RPC_URL)." />
      </>
    );

  return (
    <>
      {head}
      <section className="panel tx-panel" style={{ marginTop: "1.25rem" }} aria-labelledby="tx-facts">
        <h2 id="tx-facts">Read from the Ulak L1 RPC</h2>
        {q.isPending ? (
          <Loading what="the receipt" />
        ) : q.isError ? (
          <ErrorBox message="Could not read the transaction from Ulak L1." raw={rawError(q.error)}>
            <button type="button" className="btn btn-secondary" onClick={() => q.refetch()}>
              Retry
            </button>
          </ErrorBox>
        ) : q.data === null ? (
          <p data-state="empty">No receipt for this hash on Ulak L1 (chain {L1_CHAIN_ID}). It may be pending, on another chain, or never sent.</p>
        ) : (
          <>
            <dl className="facts">
              <dt>Status</dt>
              <dd className={q.data.receipt.status === "success" ? "ok-text" : "bad-text"}>{q.data.receipt.status === "success" ? "Success" : "Reverted"}</dd>
              <dt>Block</dt>
              <dd className="num">#{String(q.data.receipt.blockNumber)}</dd>
              <dt>Time (UTC)</dt>
              <dd>{new Date(Number(q.data.timestamp) * 1000).toISOString().replace("T", " ").slice(0, 19)}</dd>
              <dt>From</dt>
              <dd className="mono">{q.data.receipt.from}</dd>
              <dt>To</dt>
              <dd className="mono">{q.data.receipt.to ?? `Contract creation ${q.data.receipt.contractAddress ?? ""}`}</dd>
              <dt>Gas used</dt>
              <dd className="num">{String(q.data.receipt.gasUsed)}</dd>
            </dl>
            <h3 style={{ marginTop: "1.25rem", fontSize: "1.05rem" }}>Events ({q.data.receipt.logs.length})</h3>
            {q.data.receipt.logs.length === 0 ? (
              <p data-state="empty">No events.</p>
            ) : (
              <ul className="events">
                {q.data.receipt.logs.map((log) => {
                  const d = decode(log);
                  return (
                    <li key={log.logIndex}>
                      <strong>{d ? d.name : "Unknown event"}</strong> <span className="sub mono">from {log.address}</span>
                      {d ? (
                        <dl>
                          {d.args.map(([k, v]) => (
                            <div key={k} style={{ display: "contents" }}>
                              <dt>{k}</dt>
                              <dd>{v}</dd>
                            </div>
                          ))}
                        </dl>
                      ) : (
                        <p className="sub mono" style={{ overflowWrap: "anywhere", margin: ".3rem 0 0" }}>
                          topic0 {log.topics[0]}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </section>

      <section className="panel verify" style={{ marginTop: "1.5rem" }} aria-labelledby="verify-title">
        <h2 id="verify-title">Check it yourself</h2>
        <p className="sub">The same receipt, straight from the public Ulak L1 RPC:</p>
        <pre>{curl(hash)}</pre>
        <CopyButton text={curl(hash)} what="RPC command" label="Copy command" />
        <p className="sub">
          Also on the{" "}
          <a href={explorer.l1.builderHubTx(hash)} target="_blank" rel="noreferrer">
            Builder Hub explorer
          </a>
          . It opens only after you add Ulak L1 (chain {L1_CHAIN_ID}) in your Builder Console; otherwise it says &quot;Chain Not Found&quot;.
        </p>
      </section>
    </>
  );
}
