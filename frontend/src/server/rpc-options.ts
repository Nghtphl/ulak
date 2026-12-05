// Transport options of the /api/pay clients. A rate-limited node (429) must not be asked again
// four times per request (viem's default retryCount is 3): the buyer can retry, and the public
// nodes ban noisy clients (son_rotus F-011).
export const PAY_HTTP_OPTIONS = { retryCount: 0, timeout: 10_000 } as const;
