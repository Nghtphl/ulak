// Cached, read-only proxy to the Ulak L1 RPC for the browser (POST /api/l1).
//
// Why: the managed L1 node answers 429 after a burst of about 20 requests from one IP, and the 429
// has no CORS header, so the browser shows a CORS error and the read fails. Here the reads are
// cached, identical requests in flight are joined, calls to the node are paced, a 429 or 5xx is
// retried with backoff, and while the node refuses, the last answer we had is served (stale, at
// most STALE_MS old) instead of an error. The node's limit clears only after a minute or two
// (relayer/README.md), so pacing and the stale answer matter more than retrying. Only the read
// methods below pass; transactions are sent by the wallet, never through
// here. Per server instance (on Vercel each instance has its own cache), which is enough to stay
// under the node's limit for the demo's traffic.

export const READ_METHODS = new Set([
  "eth_chainId",
  "eth_blockNumber",
  "eth_call",
  "eth_getBalance",
  "eth_getLogs",
  "eth_getBlockByNumber",
  "eth_getTransactionReceipt",
  // viem's waitForTransactionReceipt asks for the transaction while it waits for the receipt.
  "eth_getTransactionByHash",
]);

export const MAX_BATCH = 50;
export const MAX_BODY_BYTES = 256 * 1024;
/** Head-dependent answers (latest block, balances, calls at "latest", missing receipts). */
export const HEAD_TTL_MS = 10_000;
/** Answers fixed by a block at or below the head: Avalanche blocks are final once accepted. */
export const FINAL_TTL_MS = 10 * 60_000;
export const CHAIN_ID_TTL_MS = 60 * 60_000;
const MISSING_RECEIPT_TTL_MS = 2_000;
const MAX_ENTRIES = 2_000;
const MAX_CACHED_BYTES = 512 * 1024;
/** Cap on all cached answers together, per instance. */
const MAX_TOTAL_BYTES = 32 * 1024 * 1024;
/** While the node refuses, an expired answer is still served for this long. */
export const STALE_MS = 10 * 60_000;
const RETRY_DELAYS_MS = [500, 1_000, 2_000, 4_000];
const MAX_CONCURRENT = 4;
/** Pacing of calls to the node: a bucket of BURST calls, refilled at RATE_PER_S. */
const BURST = 10;
/** After the retries run out on a 429, answers that have a stale copy skip the node this long. */
const COOLDOWN_MS = 30_000;
const RATE_PER_S = 4;

/** Under Vercel's 4.5 MB response limit, with room for the JSON-RPC envelope and a batch. */
const MAX_ANSWER_BYTES = 3 * 1024 * 1024;
/** Widest eth_getLogs block range accepted when both ends are numbers (the app asks for 100). */
export const MAX_LOG_RANGE = 10_000n;

const BUSY_CODE = -32005;
type RpcError = { code: number; message: string; data?: unknown };
/** A node answer without its id: what is cached and shared between callers. */
export type Answer = { result: unknown } | { error: RpcError };
type Id = string | number | null;
export type RpcRequest = { jsonrpc: "2.0"; id: Id; method: string; params?: unknown[] };
export type RpcResponse = { jsonrpc: "2.0"; id: Id } & Answer;

export type Deps = {
  upstream: string;
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
};

const isHexNumber = (v: unknown): v is string => typeof v === "string" && /^0x[0-9a-fA-F]+$/.test(v);

export function createL1Reader(deps: Deps) {
  const doFetch = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const cache = new Map<string, { answer: Answer; until: number; bytes: number }>();
  let totalBytes = 0;
  const drop = (key: string) => {
    const e = cache.get(key);
    if (e) totalBytes -= e.bytes;
    cache.delete(key);
  };
  let tokens = BURST;
  let refilledAt = now();
  const inflight = new Map<string, Promise<Answer>>();
  let head = -1n; // highest block number the node has reported
  let pausedUntil = 0; // after a 429, every upstream call waits until then
  let active = 0;
  let upstreamCalls = 0;
  let limitedCalls = 0;
  const queue: (() => void)[] = [];

  const slot = () =>
    active < MAX_CONCURRENT ? (active++, Promise.resolve()) : new Promise<void>((r) => queue.push(() => (active++, r())));
  /** A concurrency slot and a pacing token. */
  async function acquire() {
    await slot();
    for (;;) {
      const t = now();
      tokens = Math.min(BURST, tokens + ((t - refilledAt) / 1000) * RATE_PER_S);
      refilledAt = t;
      if (tokens >= 1) {
        tokens -= 1;
        return;
      }
      await sleep(Math.ceil(((1 - tokens) / RATE_PER_S) * 1000));
    }
  }
  const release = () => {
    active--;
    queue.shift()?.();
  };

  /** true when `tag` names a block at or below the known head (its answer can no longer change). */
  const settled = (tag: unknown) => isHexNumber(tag) && head >= 0n && BigInt(tag) <= head;

  function ttl(req: RpcRequest, answer: Answer): number {
    const p = req.params ?? [];
    if ("error" in answer) {
      // A simulation before a write (it carries `from`) must see the latest state, even when it reverts.
      if (req.method === "eth_call" && (p[0] as { from?: unknown } | undefined)?.from) return 0;
      // A revert is an answer about the current state; anything else (limits, node trouble) is not cached.
      return answer.error.code === 3 || /revert/i.test(answer.error.message) ? HEAD_TTL_MS : 0;
    }
    const r = answer.result;
    switch (req.method) {
      case "eth_chainId":
        return CHAIN_ID_TTL_MS;
      case "eth_blockNumber":
        return HEAD_TTL_MS;
      case "eth_getTransactionReceipt":
      case "eth_getTransactionByHash":
        // Found once, it stays; a pending transaction gets a block on the next poll.
        return r === null ? MISSING_RECEIPT_TTL_MS : (r as { blockNumber?: unknown })?.blockNumber ? FINAL_TTL_MS : MISSING_RECEIPT_TTL_MS;
      case "eth_getBlockByNumber":
        return r !== null && settled(p[0]) ? FINAL_TTL_MS : HEAD_TTL_MS;
      case "eth_getBalance":
        return settled(p[1]) ? FINAL_TTL_MS : HEAD_TTL_MS;
      case "eth_call": {
        // A simulation before a write (it carries `from`) must see the latest state.
        if ((p[0] as { from?: unknown } | undefined)?.from) return 0;
        return settled(p[1]) ? FINAL_TTL_MS : HEAD_TTL_MS;
      }
      case "eth_getLogs": {
        const f = (p[0] ?? {}) as { toBlock?: unknown; blockHash?: unknown };
        return f.blockHash || settled(f.toBlock) ? FINAL_TTL_MS : HEAD_TTL_MS;
      }
      default:
        return 0;
    }
  }

  async function upstreamCall(req: RpcRequest): Promise<Answer> {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: req.method, params: req.params ?? [] });
    for (let attempt = 0; ; attempt++) {
      // Wait out a pause, but not a whole cool-down: a request with nothing cached still tries.
      const wait = Math.min(pausedUntil - now(), 2_000);
      if (wait > 0) await sleep(wait);
      await acquire();
      let status = 0;
      let retryAfterMs = 0;
      let json: unknown = null;
      try {
        const res = await doFetch(deps.upstream, { method: "POST", headers: { "content-type": "application/json" }, body, cache: "no-store" });
        status = res.status;
        retryAfterMs = Number(res.headers.get("retry-after")) * 1000 || 0;
        // A 4xx other than 429 can carry the node's own JSON-RPC error (bad params): pass it on.
        if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) json = await res.json().catch(() => null);
      } catch {
        status = 0; // network error: retried like a 5xx
      } finally {
        release();
      }
      const a = json as Partial<{ result: unknown; error: RpcError }> | null;
      // A 4xx that is not a JSON-RPC answer is the caller's problem, not worth five attempts.
      if (status >= 400 && status < 500 && status !== 429 && !(a && ("result" in a || a.error)))
        return { error: { code: -32602, message: "The Ulak L1 RPC refused the request." } };
      const limited = status === 429 || a?.error?.code === BUSY_CODE;
      upstreamCalls++;
      if (limited) {
        limitedCalls++;
        console.warn(`/api/l1 upstream ${status || "error"} on ${req.method}, attempt ${attempt + 1}`);
      }
      if (a && !limited && ("result" in a || a.error)) {
        if (!a.error && JSON.stringify(a.result).length > MAX_ANSWER_BYTES)
          return { error: { code: -32005, message: "The answer is too large. Ask for a narrower block range." } };
        return a.error ? { error: a.error } : { result: a.result };
      }
      if (attempt >= RETRY_DELAYS_MS.length) {
        if (limited) pausedUntil = Math.max(pausedUntil, now() + COOLDOWN_MS);
        return { error: { code: BUSY_CODE, message: "The Ulak L1 RPC is busy. Try again in a few seconds." } };
      }
      const delay = Math.max(RETRY_DELAYS_MS[attempt], retryAfterMs) + Math.floor(Math.random() * 100);
      if (limited) pausedUntil = Math.max(pausedUntil, now() + delay);
      await sleep(delay);
    }
  }

  async function answer(req: RpcRequest): Promise<Answer> {
    const key = `${req.method}:${JSON.stringify(req.params ?? [])}`;
    const hit = cache.get(key);
    if (hit && hit.until > now()) return hit.answer;
    const stale = hit && hit.until + STALE_MS > now() ? hit.answer : null;
    // The node is refusing right now: do not add to its load if an older answer will do.
    if (stale && pausedUntil > now()) return stale;
    const joined = inflight.get(key);
    if (joined) return joined;
    const p = (async () => {
      const a = await upstreamCall(req);
      if ("error" in a && a.error.code === BUSY_CODE && stale) return stale;
      if (req.method === "eth_blockNumber" && "result" in a && isHexNumber(a.result) && BigInt(a.result) > head) head = BigInt(a.result);
      const ms = ttl(req, a);
      const bytes = ms > 0 ? JSON.stringify(a).length + key.length : 0;
      if (ms > 0 && bytes <= MAX_CACHED_BYTES) {
        drop(key);
        // Oldest first (Map keeps insertion order).
        while (cache.size > 0 && (cache.size >= MAX_ENTRIES || totalBytes + bytes > MAX_TOTAL_BYTES)) drop(cache.keys().next().value as string);
        cache.set(key, { answer: a, until: now() + ms, bytes });
        totalBytes += bytes;
      }
      return a;
    })().finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  }

  return {
    /** Answers one validated request; the caller adds its id. */
    answer,
    /** For tests. */
    stats: () => ({ cached: cache.size, bytes: totalBytes, inflight: inflight.size, head, upstreamCalls, limitedCalls }),
  };
}

/** Checks one JSON-RPC item. Returns the request, or the error response to send back for it. */
export function validate(item: unknown): RpcRequest | RpcResponse {
  const o = item as Partial<RpcRequest> | null;
  const id: Id = o && (typeof o.id === "string" || typeof o.id === "number") ? o.id : null;
  if (!o || typeof o !== "object" || o.jsonrpc !== "2.0" || typeof o.method !== "string" || (o.params !== undefined && !Array.isArray(o.params)))
    return { jsonrpc: "2.0", id, error: { code: -32600, message: "Invalid JSON-RPC request." } };
  if (!READ_METHODS.has(o.method))
    return { jsonrpc: "2.0", id, error: { code: -32601, message: `${o.method} is not available here: this endpoint only reads.` } };
  if (o.method === "eth_getLogs") {
    // Only logs of a contract (or one block): a filter with no address would scan every contract's
    // events over any range (F-013).
    const f = (o.params?.[0] ?? {}) as { address?: unknown; blockHash?: unknown; fromBlock?: unknown; toBlock?: unknown };
    if (!f.address && !f.blockHash)
      return { jsonrpc: "2.0", id, error: { code: -32602, message: "eth_getLogs needs an address (or a blockHash) here." } };
    if (isHexNumber(f.fromBlock) && isHexNumber(f.toBlock) && BigInt(f.toBlock) - BigInt(f.fromBlock) > MAX_LOG_RANGE)
      return { jsonrpc: "2.0", id, error: { code: -32602, message: `eth_getLogs spans more than ${MAX_LOG_RANGE} blocks. Ask for a narrower range.` } };
  }
  return { jsonrpc: "2.0", id, method: o.method, params: o.params };
}

/** Handles a parsed body (one request or a batch). Returns the JSON body to send, or null for a bad body. */
export async function handleL1Read(body: unknown, reader: ReturnType<typeof createL1Reader>): Promise<RpcResponse | RpcResponse[] | null> {
  const one = async (item: unknown): Promise<RpcResponse> => {
    const v = validate(item);
    if (!("method" in v)) return v;
    return { jsonrpc: "2.0", id: v.id, ...(await reader.answer(v)) };
  };
  if (Array.isArray(body)) {
    if (body.length === 0 || body.length > MAX_BATCH) return null;
    return Promise.all(body.map(one));
  }
  return one(body);
}
