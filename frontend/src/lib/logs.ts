// Paginated eth_getLogs. Fuji's public RPC refuses ranges over 100 blocks, so the app never scans
// C-Chain history (payments are tracked by tx hash). On the L1 every request stays within
// `chunk` blocks and never asks past the current head (the node rejects toBlock > head).
import type { AbiEvent, Address, GetLogsReturnType, PublicClient } from "viem";

type LogsClient = Pick<PublicClient, "getBlockNumber" | "getLogs">;

export type ScanParams<E extends AbiEvent> = {
  address: Address;
  event: E;
  args?: Record<string, unknown>;
  fromBlock: bigint;
  /** Defaults to the current head; clamped to it. */
  toBlock?: bigint;
  chunk: bigint;
};

/** Block ranges [from, to] of at most `chunk` blocks covering from..to, oldest first. */
export function chunkRanges(from: bigint, to: bigint, chunk: bigint): [bigint, bigint][] {
  if (chunk <= 0n) throw new Error("chunk must be positive");
  const out: [bigint, bigint][] = [];
  for (let start = from; start <= to; start += chunk) {
    const end = start + chunk - 1n < to ? start + chunk - 1n : to;
    out.push([start, end]);
  }
  return out;
}

export async function scanLogs<E extends AbiEvent>(client: LogsClient, p: ScanParams<E>) {
  const head = await client.getBlockNumber();
  const to = p.toBlock === undefined || p.toBlock > head ? head : p.toBlock;
  const logs: GetLogsReturnType<E> = [];
  for (const [fromBlock, toBlock] of chunkRanges(p.fromBlock, to, p.chunk)) {
    const part = await client.getLogs({ address: p.address, event: p.event, args: p.args as never, fromBlock, toBlock });
    logs.push(...(part as GetLogsReturnType<E>));
  }
  return logs;
}

/** Same ranges, aligned to `to` and newest first: [to-chunk+1, to], ... */
export function chunkRangesBackward(from: bigint, to: bigint, chunk: bigint): [bigint, bigint][] {
  if (chunk <= 0n) throw new Error("chunk must be positive");
  const out: [bigint, bigint][] = [];
  for (let end = to; end >= from; end -= chunk) {
    const start = end - chunk + 1n > from ? end - chunk + 1n : from;
    out.push([start, end]);
  }
  return out;
}

/** Newest-first search that stops at the first chunk with a match (for one-off lookups). */
export async function findLatestLog<E extends AbiEvent>(client: LogsClient, p: ScanParams<E>) {
  const head = await client.getBlockNumber();
  const to = p.toBlock === undefined || p.toBlock > head ? head : p.toBlock;
  const ranges = chunkRangesBackward(p.fromBlock, to, p.chunk);
  for (const [fromBlock, toBlock] of ranges) {
    const part = await client.getLogs({ address: p.address, event: p.event, args: p.args as never, fromBlock, toBlock });
    if (part.length) return part[part.length - 1] as GetLogsReturnType<E>[number];
  }
  return null;
}
