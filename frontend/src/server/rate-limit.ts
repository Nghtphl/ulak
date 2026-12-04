// Fixed-window rate limit per key, in memory. Per server instance only: on Vercel each instance
// has its own window, so this slows abuse down but is not a global limit.
export function createRateLimiter(opts: { limit: number; windowMs: number; maxKeys?: number }) {
  const hits = new Map<string, { start: number; count: number }>();
  const maxKeys = opts.maxKeys ?? 10_000;
  return {
    /** true if the request is allowed. */
    take(key: string, now = Date.now()): boolean {
      const w = hits.get(key);
      if (!w || now - w.start >= opts.windowMs) {
        if (hits.size >= maxKeys) hits.clear();
        hits.set(key, { start: now, count: 1 });
        return true;
      }
      w.count++;
      return w.count <= opts.limit;
    },
  };
}

/** Client IP behind Vercel's proxy: first x-forwarded-for entry, else x-real-ip. */
export function clientIp(headers: Headers): string {
  return headers.get("x-forwarded-for")?.split(",")[0]?.trim() || headers.get("x-real-ip") || "unknown";
}
