// Payments this server instance has sent that the L1 may not show yet (son_rotus F-003).
//
// /api/pay checks the open balance on the L1, but a payment is only applied there 2-4 s after its
// Fuji tx (longer if the relayer has to be restarted). Without this, two payments sent in that
// window could each fit the open balance and together overpay it; the excess would be queued as a
// refund that the one-way bridge cannot send. The same signed body sent twice would also be
// broadcast twice (the second tx reverts and costs the platform gas).
//
// Per invoice we keep the paid amount the L1 showed when the oldest pending payment was reserved
// (`base`) and the sum of the reserved amounts. Teleporter delivers in order, so whatever the L1's
// paid amount has grown by since `base` has been delivered:
//   still in flight = max(0, base + reserved - paidNow)
// When nothing is in flight the entry is dropped. A payment that ends up refunded instead of
// applied never raises paidNow, so entries also expire after TTL_MS. Per server instance, like the
// rate limit and the send lock.

export const TTL_MS = 10 * 60_000;

type Entry = { base: bigint; reserved: bigint; until: number };

export type Inflight = {
  /** Amount sent for this invoice that the L1's `paidNow` does not include yet. */
  pending(invoiceId: bigint, paidNow: bigint): bigint;
  /** Records a payment about to be sent. Returns a release function for when it is not sent. */
  reserve(invoiceId: bigint, paidNow: bigint, amount: bigint, authKey: string): () => void;
  /** Whether this exact authorization (from + nonce) is already being sent. */
  sending(authKey: string): boolean;
};

export function createInflight(now: () => number = Date.now): Inflight {
  const byInvoice = new Map<string, Entry>();
  const auths = new Map<string, number>();

  const live = (id: bigint, paidNow: bigint): Entry | undefined => {
    const k = id.toString();
    const e = byInvoice.get(k);
    if (!e) return undefined;
    if (now() > e.until || e.base + e.reserved <= paidNow) {
      byInvoice.delete(k);
      return undefined;
    }
    return e;
  };

  return {
    pending(id, paidNow) {
      const e = live(id, paidNow);
      return e ? e.base + e.reserved - paidNow : 0n;
    },
    reserve(id, paidNow, amount, authKey) {
      const k = id.toString();
      const e = live(id, paidNow) ?? { base: paidNow, reserved: 0n, until: 0 };
      e.reserved += amount;
      e.until = now() + TTL_MS;
      byInvoice.set(k, e);
      if (auths.size > 1_000) for (const [a, u] of auths) if (now() > u) auths.delete(a);
      auths.set(authKey, now() + TTL_MS);
      return () => {
        // Only the entry this reservation went into: a newer one (the old one expired or was
        // overtaken by the L1) belongs to other payments.
        if (byInvoice.get(k) === e) {
          e.reserved -= amount;
          if (e.reserved <= 0n) byInvoice.delete(k);
        }
        auths.delete(authKey);
      };
    },
    sending(authKey) {
      const until = auths.get(authKey);
      if (until === undefined) return false;
      if (now() > until) {
        auths.delete(authKey);
        return false;
      }
      return true;
    },
  };
}
