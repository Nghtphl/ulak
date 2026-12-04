#!/usr/bin/env node
// Local JSON-RPC record/replay proxy for tests (son_rotus, docs/audit/DECISIONS.md D-04).
//
// Why: the relayer, the watchdog and preflight share this machine's IP with the tests. The
// managed Ulak L1 node answers 429 after ~20 requests in a burst, and the public Fuji RPC has
// banned this IP before (README §15). Every test talks to this proxy instead of the real RPCs:
//
//   http://127.0.0.1:8645/l1    -> L1 upstream   (env PROXY_L1_UPSTREAM, default $L1_RPC_URL)
//   http://127.0.0.1:8645/fuji  -> Fuji upstream (env PROXY_FUJI_UPSTREAM, default public RPC)
//
// Modes (env PROXY_MODE):
//   live    forward everything, cache nothing (live E2E; agents' cast calls)
//   replay  serve from the cache; a miss is forwarded once and recorded (default)
//   offline serve from the cache only; a miss is a JSON-RPC error (deterministic matrix runs)
// Every forwarded call waits for its turn in a per-upstream queue: at most PROXY_L1_RPS (default 1)
// and PROXY_FUJI_RPS (default 3) calls per second. On HTTP 429 the upstream pauses 30 s.
// eth_sendRawTransaction is forwarded only with PROXY_ALLOW_SEND=1 and never cached.
// Stats: GET /stats. The cache lives in e2e/.rpc-cache/<chain>.json (git-ignored).
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PROXY_PORT ?? 8645);
const MODE = process.env.PROXY_MODE ?? "replay";
const ALLOW_SEND = process.env.PROXY_ALLOW_SEND === "1";
const CACHE_DIR = process.env.PROXY_CACHE_DIR ?? path.join(here, ".rpc-cache");
fs.mkdirSync(CACHE_DIR, { recursive: true });

const chains = {
  l1: {
    upstream: process.env.PROXY_L1_UPSTREAM ?? process.env.L1_RPC_URL,
    rps: Number(process.env.PROXY_L1_RPS ?? 1),
  },
  fuji: {
    upstream: process.env.PROXY_FUJI_UPSTREAM ?? "https://api.avax-test.network/ext/bc/C/rpc",
    rps: Number(process.env.PROXY_FUJI_RPS ?? 3),
  },
};
if (!chains.l1.upstream) {
  console.error("rpc-proxy: set PROXY_L1_UPSTREAM or L1_RPC_URL");
  process.exit(1);
}

const stats = { l1: { hit: 0, miss: 0, forwarded: 0, upstream429: 0 }, fuji: { hit: 0, miss: 0, forwarded: 0, upstream429: 0 } };

for (const [name, c] of Object.entries(chains)) {
  c.file = path.join(CACHE_DIR, `${name}.json`);
  c.cache = fs.existsSync(c.file) ? JSON.parse(fs.readFileSync(c.file, "utf8")) : {};
  c.queue = Promise.resolve();
  c.nextAt = 0;
  c.dirty = false;
}
setInterval(() => {
  for (const c of Object.values(chains)) {
    if (!c.dirty) continue;
    fs.writeFileSync(c.file, JSON.stringify(c.cache));
    c.dirty = false;
  }
}, 2000).unref();

const keyOf = (m) => `${m.method} ${JSON.stringify(m.params ?? [])}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const NEVER_CACHE = new Set(["eth_sendRawTransaction", "eth_getTransactionCount", "eth_estimateGas", "eth_gasPrice", "eth_maxPriorityFeePerGas", "eth_feeHistory"]);

function cacheable(m, answer) {
  if (MODE === "live" || NEVER_CACHE.has(m.method) || "error" in answer) return false;
  // A missing receipt or tx is a moment in time, not a fact.
  if ((m.method === "eth_getTransactionReceipt" || m.method === "eth_getTransactionByHash") && answer.result === null) return false;
  return true;
}

function forward(chain, m) {
  const c = chains[chain];
  const run = async () => {
    for (let attempt = 0; attempt < 4; attempt++) {
      const wait = c.nextAt - Date.now();
      if (wait > 0) await sleep(wait);
      c.nextAt = Date.now() + 1000 / c.rps;
      stats[chain].forwarded++;
      const res = await fetch(c.upstream, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: m.method, params: m.params ?? [] }),
      }).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }));
      if (res.status === 429) {
        stats[chain].upstream429++;
        c.nextAt = Date.now() + 30_000;
        continue;
      }
      const text = await res.text();
      try {
        const j = JSON.parse(text);
        return "error" in j ? { error: j.error } : { result: j.result };
      } catch {
        return { error: { code: -32603, message: `rpc-proxy: upstream HTTP ${res.status}` } };
      }
    }
    return { error: { code: -32005, message: "rpc-proxy: upstream rate-limited (429)" } };
  };
  const p = c.queue.then(run, run);
  c.queue = p.catch(() => undefined);
  return p;
}

async function answer(chain, m) {
  const c = chains[chain];
  if (m.method === "eth_sendRawTransaction" && !ALLOW_SEND) {
    return { error: { code: -32601, message: "rpc-proxy: sends are disabled (PROXY_ALLOW_SEND=1)" } };
  }
  const key = keyOf(m);
  if (MODE !== "live" && key in c.cache) {
    stats[chain].hit++;
    return c.cache[key];
  }
  stats[chain].miss++;
  if (MODE === "offline") return { error: { code: -32000, message: `rpc-proxy: offline miss ${m.method}` } };
  const a = await forward(chain, m);
  if (cacheable(m, a)) {
    c.cache[key] = a;
    c.dirty = true;
  }
  return a;
}

http
  .createServer(async (req, res) => {
    if (req.method === "GET" && req.url === "/stats") {
      res.setHeader("content-type", "application/json");
      return res.end(JSON.stringify({ mode: MODE, stats }));
    }
    const chain = req.url?.replace(/^\//, "").split(/[/?]/)[0];
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-headers", "content-type");
    if (req.method === "OPTIONS") return res.end();
    if (!(chain in chains) || req.method !== "POST") {
      res.statusCode = 404;
      return res.end("rpc-proxy: POST /l1 or /fuji");
    }
    let body = "";
    for await (const chunk of req) body += chunk;
    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch {
      res.statusCode = 400;
      return res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }));
    }
    const one = async (m) => ({ jsonrpc: "2.0", id: m.id ?? null, ...(await answer(chain, m)) });
    const out = Array.isArray(parsed) ? await Promise.all(parsed.map(one)) : await one(parsed);
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(out));
  })
  .listen(PORT, "127.0.0.1", () => {
    console.log(`rpc-proxy ${MODE} on http://127.0.0.1:${PORT} (/l1 ${chains.l1.rps}/s, /fuji ${chains.fuji.rps}/s)`);
  });
