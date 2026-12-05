// POST /api/l1: the browser's read-only path to the Ulak L1 RPC (cached, joined, retried on 429).
// JSON-RPC, one request or a batch. Only read methods (server/l1-read.ts); the wallet sends
// transactions itself. Upstream: L1_RPC_URL, else NEXT_PUBLIC_L1_RPC_URL.
import { NextResponse } from "next/server";
import { publicEnv } from "@/config/env";
import { MAX_BODY_BYTES, createL1Reader, handleL1Read } from "@/server/l1-read";
import { clientIp, createRateLimiter } from "@/server/rate-limit";

const upstream = process.env.L1_RPC_URL || publicEnv.l1RpcUrl;
const reader = upstream ? createL1Reader({ upstream }) : null;
// Generous: one page load is a few batched requests; this only slows a script down.
const limiter = createRateLimiter({ limit: 600, windowMs: 60_000 });
const noStore = { "cache-control": "no-store" };

export async function POST(request: Request) {
  if (!reader) return NextResponse.json({ error: "The Ulak L1 RPC is not configured.", code: "not_configured" }, { status: 503 });
  if (!limiter.take(clientIp(request.headers)))
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32005, message: "Too many requests. Wait a minute and try again." } }, { status: 429 });

  const text = await request.text();
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Request too large." } }, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error." } }, { status: 400 });
  }
  // A batch costs one request per item: the node is what is being protected, not this server.
  if (Array.isArray(body) && body.length > 1 && !limiter.take(clientIp(request.headers), Date.now(), Math.min(body.length, 50) - 1))
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32005, message: "Too many requests. Wait a minute and try again." } }, { status: 429 });
  const out = await handleL1Read(body, reader);
  if (!out) return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "A batch holds 1 to 50 requests." } }, { status: 400 });
  return NextResponse.json(out, { headers: noStore });
}
