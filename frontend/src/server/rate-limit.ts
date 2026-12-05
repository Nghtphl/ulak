// Fixed-window rate limit per key, in memory. Per server instance only: on Vercel each instance
// has its own window, so this slows abuse down but is not a global limit.
export function createRateLimiter(opts: { limit: number; windowMs: number; maxKeys?: number }) {
  const hits = new Map<string, { start: number; count: number }>();
  const maxKeys = opts.maxKeys ?? 10_000;
  return {
    /** true if the request is allowed; `cost` > 1 for a request that stands for several (a batch). */
    take(key: string, now = Date.now(), cost = 1): boolean {
      const w = hits.get(key);
      if (!w || now - w.start >= opts.windowMs) {
        if (hits.size >= maxKeys) {
          // Drop expired windows first, then the oldest keys; never everyone at once (that would
          // reset a blocked caller's window).
          for (const [k, v] of hits) if (now - v.start >= opts.windowMs) hits.delete(k);
          // Keep callers that are over the limit: they are the ones the table is for.
          for (const [k, v] of hits) {
            if (hits.size < maxKeys) break;
            if (v.count <= opts.limit) hits.delete(k);
          }
        }
        hits.set(key, { start: now, count: cost });
        return cost <= opts.limit;
      }
      w.count += cost;
      return w.count <= opts.limit;
    },
  };
}

/** Client IP behind Vercel's proxy: first x-forwarded-for entry, else x-real-ip. */
export function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "unknown";
}
