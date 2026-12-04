// POST /api/pay: relays a buyer-signed USDC authorization to PayRouter.pay on Fuji and returns
// the tx hash right away. Node.js runtime (the default; Cache Components forbids the `runtime`
// export). Never logs the request body, signatures or keys.
import { NextResponse } from "next/server";
import { clientIp, createRateLimiter } from "@/server/rate-limit";
import { handlePay } from "@/server/pay";
import { platform } from "@/server/platform";

const limiter = createRateLimiter({ limit: 10, windowMs: 60_000 });

export async function POST(request: Request) {
  if (!limiter.take(clientIp(request.headers)))
    return NextResponse.json({ error: "Too many requests. Wait a minute and try again.", code: "rate_limited" }, { status: 429 });

  const p = platform();
  if (!p.ok) return NextResponse.json({ error: p.reason, code: "not_configured" }, { status: 503 });

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "The body must be JSON.", code: "invalid_request" }, { status: 400 });
  }

  let result;
  try {
    result = await handlePay(body, p.deps);
  } catch {
    console.error("/api/pay 500 unexpected");
    return NextResponse.json({ error: "Unexpected server error.", code: "internal" }, { status: 500 });
  }
  if (result.status >= 500) console.error(`/api/pay ${result.status} ${"code" in result.body ? result.body.code : ""}`);
  return NextResponse.json(result.body, { status: result.status, headers: { "cache-control": "no-store" } });
}
