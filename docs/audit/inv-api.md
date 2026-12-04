# son_rotus: API and server inventory (inv-api)

Scope: `frontend/src/app/api/pay/route.ts`, `frontend/src/app/api/l1/route.ts`, `frontend/src/server/*`, and the lib code they call (`lib/pay.ts`, `lib/amount.ts`, `lib/errors.ts`, `lib/data.ts`, `lib/invoice.ts`, `config/contracts.ts`, `config/env.ts`). `lib/bridge/*` is **not imported by any server file**. Only the browser uses it, and it POSTs to `/api/pay` (`lib/bridge/teleporter.ts:34`), so this inventory covers it only as a caller.

Method: vitest with mocked deps and stubbed `fetch`. Every audit file replaces global `fetch` with a stub that throws `network blocked`, and `@/server/platform` is mocked, so `PLATFORM_PRIVATE_KEY` is never read. No chain was contacted. The one network call was a `curl -I` to the live Vercel root (`/`) to read its response headers.

Audit test files (added only; no source or existing test was changed):
- `frontend/src/server/pay.audit.test.ts` (24 tests, 7 fail)
- `frontend/src/server/l1-read.audit.test.ts` (15 tests, 6 fail)
- `frontend/src/server/routes.audit.test.ts` (16 tests, 4 fail)

**Gate warning:** SON_ROTUS §11 gate 2 requires the frontend unit tests to pass. With these files in the tree `npm test` is red (17 intentional failures), so before any push the audit tests must be fixed by the fixes below, moved out of `src/` (vitest includes `src/**/*.test.ts`), or excluded from the gate run. They are untracked and uncommitted.

Run them with `cd frontend && npx vitest run src/server/pay.audit.test.ts src/server/l1-read.audit.test.ts src/server/routes.audit.test.ts`. Result: 55 tests, 38 pass, 17 fail. Every failure is a recorded finding, listed below.

- The full suite has 171 tests: 154 pass and the same 17 fail. The 116 existing tests are all green.
- `npx tsc --noEmit` is clean, and `eslint` is clean on the audit files.
- `npm test` (`vitest run`) is now red because of the 17 intentional failures. `next build` does not run tests, but it does typecheck `**/*.ts`, which passes.

---

## 1. Inventory

### 1.1 POST /api/pay (`app/api/pay/route.ts`, `server/pay.ts`)

| ID | Item | Detail |
|---|---|---|
| I-001 | Methods | `POST` only. Next answers any other method with 405 (`node_modules/next/dist/docs/app/getting-started/route-handlers.md:43`). No `OPTIONS` export, so Next auto-implements it and sends no CORS headers. |
| I-002 | Runtime | Node.js (the default; `cacheComponents` forbids a `runtime` export). No `maxDuration`. |
| I-003 | Rate limit | `createRateLimiter({limit: 10, windowMs: 60_000})`: fixed window, in memory, **per instance**, keyed by `clientIp()` (first `x-forwarded-for` entry, else `x-real-ip`, else `"unknown"`). Taken **before** the config check and the body parse. When the map reaches 10 000 keys it is cleared entirely. |
| I-004 | Config | `platform()` (`server/platform.ts:16`): the key must match `^0x[0-9a-fA-F]{64}$`, the contracts must be set, and an L1 URL must exist. The result, failure included, is cached for the life of the instance. Its viem clients use default `http()` settings: retryCount 3 and a 10 s timeout. L1 is read **directly** at `L1_RPC_URL`, not through `/api/l1`. |
| I-005 | Body | `request.json()`. No content-type check and no size check beyond the platform's own (Vercel: "Vercel Functions accept request bodies up to 4.5 MB by default"; over it, 413 `FUNCTION_PAYLOAD_TOO_LARGE`; https://vercel.com/docs/functions/limitations). |
| I-006 | Schema | `z.strictObject` (`pay.ts:29`), so unknown keys are refused. `invoiceId`, `value`, `validAfter`, `validBefore`: `^\d{1,78}$`, then BigInt, then ≤ uint256. `seller`, `from`: `^0x[0-9a-fA-F]{40}$`, then `getAddress` (no checksum enforcement). `salt`, `nonce`: `^0x[0-9a-fA-F]{64}$`, lowercased. `signature`: `^0x(hex pairs){65,2048}$` (65 B for ECDSA, up to 2 KiB for ERC-1271). |
| I-007 | Amount | `MIN_PAYMENT_USDC6 = 10_000` (0.01) and `MAX_PAYMENT_USDC6 = 10_000_000_000` (10 000 USDC) (`config/contracts.ts:21-22`). The amount is an integer string in 6-decimal base units, so the API has no notion of "decimals". `parseUsdc` (`lib/amount.ts:13`) is UI-only: at most 6 decimals, no sign, ASCII digits only, ≤ uint128. |
| I-008 | Nonce binding | `nonceFor(target, {invoiceId, seller, amount, salt})` is recomputed from the **server** config: L1 blockchainId, invoiceBook, payRouter/gateway, and remote/minter (`lib/pay.ts:106`). If it differs from `nonce`, the reply is 400 `nonce_mismatch`. This happens before any chain read. |
| I-009 | Time window | Refused with `expired` if `validBefore <= now + 30`. Refused with `not_yet_valid` if `validAfter >= now`. |
| I-010 | L1 pre-checks | `getInvoice`: the status must be Open(1) or Partial(2) and `inv.seller == seller`. Then `value <= amount - paid`. Then `isVerified(from)` and `isVerified(seller)`. That is 3 L1 `eth_call`s per request. |
| I-011 | Fuji checks | `authorizationState(from, nonce)` (replay), then `simulateContract(pay, account = platform)` on PayRouter (ictt) or UlakGateway (oneway). The signature, domain, chainId, high-s, balance and `to` are checked **only** by this simulation; there is no local signature check. |
| I-012 | Send | `createPlatformSender` (`server/send.ts`): `writeContract` with the **local** account, so the tx goes out as `eth_sendRawTransaction`. It runs under a per-instance mutex (`server/mutex.ts`). The route returns the hash at once and does not wait for a receipt. |
| I-013 | Locks / caches | One send mutex per instance (orders platform nonces only). The `platform()` result is cached. There is no in-flight de-duplication on (from, nonce) and no idempotency cache. |
| I-014 | Logging | It logs only `"/api/pay <status> <code>"` for ≥ 500 and `"/api/pay 500 unexpected"`. It never logs the body, signatures, keys or error text. |

Status and code catalogue:

| Status | code | Message (`pay.ts` / `route.ts`) | Cause |
|---|---|---|---|
| 200 | — | `{txHash}` + `cache-control: no-store` | sent |
| 400 | invalid_request | `The body must be JSON.` | `request.json()` throws |
| 400 | invalid_request | `<path>: <zod message>` | schema |
| 400 | below_minimum / above_maximum | `The minimum/maximum payment is X USDC.` | I-007 |
| 400 | nonce_mismatch | `The signed nonce does not match this invoice, seller, amount and salt.` | I-008 |
| 400 | expired / not_yet_valid | `The signature has expired or is about to. Sign again.` / `...validAfter must be in the past` | I-009 |
| 409 | invoice_not_payable / overpayment / buyer_not_verified / seller_not_verified | fixed texts; overpayment includes the open balance | I-010 |
| 409 | authorization_used | `This signature was already used.` | I-011 |
| 422 | would_revert / simulation_failed | `readableError(err)` (an entry from the REVERTS map, `The transaction would revert: <reason>`, or viem `shortMessage`) | simulation |
| 429 | rate_limited | `Too many requests. Wait a minute and try again.` | I-003 |
| 500 | internal | `Unexpected server error.` | throw in handlePay |
| 502 | send_failed | `The payment could not be sent: <readableError> Your signature was not used; you can retry.` | send throws |
| 503 | not_configured | `platform().reason` (three generic texts) | I-004 |
| 503 | l1_unavailable / fuji_unavailable | `Could not read the invoice on the Ulak L1: <readableError>` / `Could not reach Fuji: <readableError>` | RPC failure |

Only the `handlePay` replies carry `cache-control: no-store`; the 400 parse, 429 and 503 replies do not. POST responses are not cached anyway.

### 1.2 POST /api/l1 (`app/api/l1/route.ts`, `server/l1-read.ts`)

| ID | Item | Detail |
|---|---|---|
| I-020 | Methods | `POST` only; any other method gets 405 from Next. No CORS headers, so cross-origin browser JS cannot read the reply. A cross-site `text/plain` POST is still executed. |
| I-021 | Upstream | `L1_RPC_URL`, else `NEXT_PUBLIC_L1_RPC_URL`, captured at module load. One reader per instance. |
| I-022 | Rate limit | 600 **HTTP requests** per minute per `clientIp()` per instance. It is taken before the body is read, and batch items are not counted. |
| I-023 | Body | `request.text()` is read whole first. Then `text.length > 256*1024` gives 413 / -32600 (**UTF-16 units**, not bytes). Then `JSON.parse` failure gives 400 / -32700. |
| I-024 | Batch | 1 to 50 items (`MAX_BATCH`); outside that, 400 / -32600 `A batch holds 1 to 50 requests.` |
| I-025 | Per item | Needs `jsonrpc:"2.0"`, a string `method`, and `params` that is absent or an array; otherwise -32600. Not in the allowlist gives -32601 `<method> is not available here`, which echoes the method string. The allowlist is `eth_chainId, eth_blockNumber, eth_call, eth_getBalance, eth_getLogs, eth_getBlockByNumber, eth_getTransactionReceipt, eth_getTransactionByHash`. |
| I-026 | Param checks | **None** beyond "params is an array": no `eth_getLogs` range, address or topic limit. |
| I-027 | Cache key | `method + ":" + JSON.stringify(params)`. The id is excluded and re-attached per reply. Case and key order are significant, so variants are separate keys. |
| I-028 | TTLs | eth_chainId 60 min. eth_blockNumber and anything at "latest" 10 s. Anything at a block ≤ the known head: 10 min (`FINAL_TTL`). A found receipt or tx with a blockNumber: 10 min; a missing one: 2 s. `eth_call` with `from`: 0 (but see AF-8). A revert error (code 3 or `/revert/i`): 10 s. Other errors: not cached. `head` comes only from the node's `eth_blockNumber` answers. |
| I-029 | Cache bounds | 2 000 entries, 512 KB per entry (larger answers are not cached), 32 MB total, evicted in insertion order. |
| I-030 | Stale | While the node refuses (after a 429 or -32005), an expired entry up to `STALE_MS` = 10 min old is served **unmarked**. |
| I-031 | Upstream pacing | Concurrency 4. Token bucket with a burst of 10, refilled at 4/s. The queue is **shared by all clients**. Retries at 500 / 1000 / 2000 / 4000 ms (+ `retry-after`, + jitter) for **any** non-OK status or network error. After 429 retries run out, a 30 s cool-down. Identical keys in flight are joined. |
| I-032 | Upstream response | `res.json()` with no size cap. |

Replies: 503 `{error, code: "not_configured"}` (not JSON-RPC shaped); 429 / -32005; 413 / -32600; 400 / -32700; 400 / -32600 for batch size; 200 with per-item results or errors (node errors passed through; -32005 `The Ulak L1 RPC is busy...` after the retries) and `cache-control: no-store`. The upstream URL never appears in a reply.

### 1.3 Client IP on Vercel

`clientIp()` keys on the first `x-forwarded-for` entry (`server/rate-limit.ts:23`). `NextRequest.ip` was removed in Next 15 (`node_modules/next/dist/docs/app/guides/upgrading/version-15.md:614`) and points to `ipAddress()` from `@vercel/functions`, which is not installed here. Vercel's request-headers page (https://vercel.com/docs/headers/request-headers) says:
- *"If you are trying to use Vercel behind a proxy, we currently overwrite the `X-Forwarded-For` header and do not forward external IPs. This restriction is in place to prevent IP spoofing."*
- `x-real-ip`: *"This header is identical to the `x-forwarded-for` header."*
- `x-vercel-forwarded-for`: *"identical to the `x-forwarded-for` header. However, `x-forwarded-for` could be overwritten if you're using a proxy on top of Vercel."*

Conclusion: on Vercel, spoofing through `x-forwarded-for` is **not demonstrated** (the edge overwrites the header). It **is** spoofable on any other deploy (`next start`, Docker, a proxy in front), as shown by test R-P09. Keying on single IPv6 addresses plus the `clear()` at 10 000 keys is the more realistic bypass (AF-9).

### 1.4 Security headers

- `frontend/next.config.ts` has no `headers()`. There is no `proxy.ts` or `middleware.ts` in `frontend/` or `frontend/src/`, and no `vercel.json` anywhere.
- Live check (`curl -I https://ulak-rho.vercel.app/`, one request): `strict-transport-security: max-age=63072000; includeSubDomains; preload` only. There is **no** CSP / `frame-ancestors`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` or `X-Content-Type-Options`. See AF-13.

---

## 2. Case table

Status meanings: PASS means the behaviour is correct (notes in brackets), and FAIL means a finding.

| ID | Case | Test (file › name) | Result |
|---|---|---|---|
| A-001 | Malformed / empty JSON → 400 | routes › R-P02 | PASS |
| A-002 | Missing / wrong-type fields (number, array, string, missing signature, `{}`) | pay › P-010 | PASS |
| A-003 | Extra fields, short nonce, `-1`, > uint256, null | existing `pay.test.ts` › "schema: rejects extra fields, bad hex and non-objects" | PASS |
| A-004 | Amount strings `1.5`, ` 5000000`, `1e6`, `0x…`, `+`, `-`, empty, full-width digits refused; leading zeros = same amount | pay › P-011 | PASS |
| A-005 | Huge amounts: 78/79 nines refused; uint256 max → `above_maximum`; 0 → `below_minimum` | pay › P-012; existing "below 0.01 USDC and above the cap" | PASS |
| A-006 | >6-decimal amounts | n/a to the API (integer base units, P-011 refuses `.`); UI `parseUsdc` covered by `lib/amount.test.ts` | PASS |
| A-007 | Invalid hex, wrong `0X` prefix, odd / short / > 2 KiB signature refused; uppercase hex accepted | pay › P-013 | PASS |
| A-008 | Non-checksummed addresses normalised, no throw | pay › P-014 | PASS |
| A-009 | High-s signature | pay › P-050 | PASS (left to simulation → 422); the message is raw, see AF-14 |
| A-010 | Wrong domain / chainId | pay › P-051 | PASS (simulation → 422, readable) |
| A-011 | Expired, about to expire (now+30), boundary now+31, far future | pay › P-021; existing "expired and about-to-expire signatures" | PASS |
| A-012 | Not yet valid (`validAfter` = now, future); now-1 accepted | pay › P-020 | PASS |
| A-013 | Replay (authorization used) → 409 before simulation | pay › P-060; existing "used authorization" | PASS |
| A-014 | Nonce for another invoice / seller / salt / router / gateway / L1 → `nonce_mismatch`, no chain read | pay › P-030; existing "a PayRouter (ictt) nonce is refused by a oneway server" | PASS |
| A-015 | Amount above the open balance; the exact balance passes | pay › P-041; existing "L1 pre-checks refuse what would only be refunded" | PASS |
| A-016 | Paid (3), cancelled (4), none (0), unknown (5, 255) | pay › P-040 | PASS |
| A-017 | Buyer / seller not KYC-verified | existing "L1 pre-checks refuse what would only be refunded" | PASS |
| A-018 | Body size limit on /api/pay | routes › R-P06 | **FAIL** (AF-12) |
| A-019 | Wrong method on /api/pay | routes › R-P01 | PASS (only POST is exported → Next 405) |
| A-020 | Wrong content-type (text/plain) | routes › R-P05 | PASS (accepted; no CSRF impact, the signature is the authority) |
| A-021 | Two concurrent **different** requests: the send lock serialises and survives a failure | pay › P-062; existing "runs sends one at a time, even after a failure" | PASS |
| A-022 | Cross-instance platform nonce clash → 502, retryable | pay › P-063 | PASS |
| A-023 | Two concurrent requests with the **same** signed body | pay › P-061 | **FAIL** (AF-1) |
| A-024 | Send times out after a possible broadcast | pay › P-064 | **FAIL** (AF-2) |
| A-025 | Low platform balance | pay › P-070 | **FAIL** (AF-5): no leak, but the buyer is told to retry |
| A-026 | Leak: L1 429 → no URL / key / stack | pay › P-080 | PASS for the leak; **FAIL** on node hits (4 per request, AF-7) |
| A-027 | Leak: Fuji network error | pay › P-081 | PASS |
| A-028 | Leak: node JSON-RPC error text | pay › P-082 | **FAIL** (AF-14): the node's message is echoed as "The transaction would revert: …" |
| A-029 | Unexpected throw → generic 500, nothing in the log | routes › R-P07 | PASS |
| A-030 | Not configured → 503 generic | routes › R-P03 | PASS |
| A-031 | Valid → 200 + no-store | routes › R-P04 | PASS |
| A-032 | Rate limit: 11th request from one IP → 429, another IP unaffected | routes › R-P08 | PASS |
| A-033 | XFF first entry chooses the bucket | pay › P-090, routes › R-P09 | PASS as coded (note: spoofable off Vercel; AF-9) |
| A-034 | Limiter `maxKeys` clear resets a blocked key | pay › P-091 | **FAIL** (AF-9) |
| A-035 | Garbage 65-byte signature still costs 3 L1 reads | pay › P-052 | **FAIL** (AF-6) |
| A-040 | /api/l1 methods outside the allowlist (writes, sign, debug, admin, txpool, subscribe, case and whitespace variants, `__proto__`) | l1 › L-001; existing "passes only read methods…" | PASS |
| A-041 | Malformed JSON-RPC items | l1 › L-002 | PASS |
| A-042 | Batch 0 / 50 / 51 | l1 › L-003, routes › R-L02 | PASS |
| A-043 | `eth_getLogs` range limit | l1 › L-010 | **FAIL** (AF-3) |
| A-044 | Response size cap | l1 › L-011 | **FAIL** (AF-3) |
| A-045 | Same params, different id → one call, own ids | l1 › L-020 | PASS |
| A-046 | Casing / key order → separate keys, never mixed | l1 › L-021 | PASS (no poisoning; a cache bypass only) |
| A-047 | "latest" cached ≤ 10 s | l1 › L-022 | PASS |
| A-048 | Non-revert errors not cached | l1 › L-023 | PASS |
| A-049 | Reverted simulation (`eth_call` with `from`) cached | l1 › L-024 | **FAIL** (AF-8) |
| A-050 | Head (`FINAL_TTL`) cannot be driven by client params | l1 › L-025 | PASS |
| A-051 | Stale answer marking | l1 › L-030 | **FAIL** (AF-10) |
| A-052 | Upstream URL not echoed | l1 › L-031 | PASS |
| A-053 | HTTP 400 with a JSON-RPC body | l1 › L-032 | **FAIL** (AF-11) |
| A-054 | One client's batch starves another client | l1 › L-040 | **FAIL** (AF-4): B waits behind 50 items (~10 s) |
| A-055 | Per-IP limit counts batch items | routes › R-L04 | **FAIL** (AF-4): 650 items, no 429 |
| A-056 | 601st request → 429 JSON-RPC | routes › R-L05 | PASS |
| A-057 | ASCII > 256 KiB → 413; parse error → 400 | routes › R-L02 | PASS |
| A-058 | Multi-byte body > 256 KiB | routes › R-L03 | **FAIL** (AF-12) |
| A-059 | CORS: no `Access-Control-Allow-Origin`; only POST exported | routes › R-L01 | PASS |
| A-060 | Not configured → 503 | routes › R-L06 | PASS |
| A-070 | Security headers on /pay/[id] and /seller | routes › H-01 | **FAIL** (AF-13) |

---

## 3. Candidate findings

The severities are guesses (P0 is worst). The line numbers refer to branch `son-rotus` at `b816751`.

### AF-1 (P2): identical concurrent /api/pay requests broadcast twice
- **Symptom:** Two parallel POSTs with the same signed body both return 200 and both call `send` (test P-061). Until the first tx is mined, `authorizationState` is still false and the simulation still passes, so the second tx is broadcast. Likely outcome (not shown by the mocks): its gas estimate at `latest` does not see the pending first tx, so it is mined and reverts with "authorization is used", and the platform key pays its gas. A buyer's double-click or a script can drain the platform's AVAX: 10 requests per minute per IP per instance, and one cheap signature can be replayed until it is mined.
- **Root cause:** `frontend/src/server/pay.ts:100-121` has no in-flight or idempotency guard on (from, nonce). `frontend/src/server/send.ts:10-12` only orders nonces.
- **Fix:**
  - Keep a per-instance `Map<from:nonce, Promise<PayResult>>`: a concurrent duplicate awaits the same promise. After a 200, keep the hash for that key until `validBefore` and return it for repeats.
  - Cross-instance duplicates stay possible but rare. Optionally, re-check `authorizationState` inside the send lock.

### AF-2 (P2): "Your signature was not used; you can retry" after an unknown broadcast outcome
- **Symptom:** A `TimeoutError` (or any send error after `eth_sendRawTransaction` left the server) gets the reply 502 "…Your signature was not used; you can retry." (test P-064). The UI's Retry calls `reset()`, and the buyer signs a **new** authorization with a new salt (`components/PayInvoice.tsx:142`). If the first tx did land, the buyer pays twice.
- The L1 overpayment pre-check cannot see the first payment until it is relayed, so the second payment passes. In oneway mode its excess goes to a refund queue that cannot reach C-Chain today.
- **Root cause:** `frontend/src/server/pay.ts:122-123` makes the same claim for every send error.
- **Fix:**
  - Sign first (`wallet.signTransaction`) and compute the hash before broadcasting.
  - On a timeout or transport error after the broadcast, return e.g. 504 `send_unknown` with that hash, so the UI follows it (`?tx=`) instead of asking for a new signature.
  - Keep the "not used" text only for errors raised before the broadcast (estimate, nonce, insufficient funds).

### AF-3 (P2): /api/l1 has no eth_getLogs range limit and no response size cap
- **Symptom:** `{fromBlock:"0x0", toBlock:"latest"}` with no address is forwarded as is (L-010). A 6 MB answer is read whole and returned (L-011). Vercel: "The response body size limit is 4.5 MB, except for streamed responses" (https://vercel.com/docs/functions/limitations); the page does not say which error the client then gets, so the exact failure mode on Vercel is not verified here. It is never cached (> 512 KB), so every repeat hits the node again.
- `config/env.ts` notes that subnet-evm's `api-max-blocks-per-request` defaults to 0 (unlimited). The client uses 2 000-block chunks, but the server does not enforce them. This matters for the red line on L1 load and 429s.
- **Root cause:** `frontend/src/server/l1-read.ts:218-226` (`validate` checks only method and shape) and `:157` (`res.json()` has no cap).
- **Fix:** In `validate()`, for `eth_getLogs`:
  - require either `blockHash`, or hex `fromBlock`/`toBlock` (resolve `latest` from the head) with a span ≤ `publicEnv.l1LogsChunk` (2000);
  - otherwise answer -32602.
  - Read the upstream body with a byte cap (e.g. 2 MB) and answer -32005 or -32602 "answer too large" above it.

### AF-4 (P2): the per-IP limit counts requests, while the upstream budget is shared, so one client starves the rest
- **Symptom:** 13 batches of 50 items from one IP give 650 items and no 429 (R-L04); the theoretical ceiling is 30 000 items per minute.
- All clients share the 4 calls/s pacing queue. A single read from client B, sent right after A's 50 uncached items, reaches the node 51st (L-040), about 10 s later. That is half of the browser's 20 s timeout (`lib/clients.ts:21`).
- A cross-site `text/plain` POST can trigger the same thing, since there is no CORS preflight.
- **Root cause:** `frontend/src/app/api/l1/route.ts:15-16` takes 1 token per HTTP request. `frontend/src/server/l1-read.ts:85-100` uses one FIFO for everyone.
- **Fix:**
  - Charge the limiter per batch item, e.g. `limit: 600` items per minute.
  - Cap uncached upstream calls per HTTP request (e.g. 20); the rest get -32005.
  - Optionally, give each IP a small share of the queue.

### AF-5 (P3): low platform balance is reported as a retryable buyer error
- **Symptom:** `insufficient funds` gives 502 `send_failed`, "…exceeds the balance of the account. Your signature was not used; you can retry." (P-070). The simulation passes (eth_call needs no balance), so every payment fails at the last step. There is no distinct code and no alert. No internal data leaks.
- **Root cause:** `frontend/src/server/pay.ts:107-123`; no balance pre-check.
- **Fix:** Read `getBalance(platform)` before the simulation, cached for about 30 s. Below a threshold, answer 503 `platform_unfunded` ("Payments are paused; try later") and `console.error` once.

### AF-6 (P3): any well-formed body costs 3 L1 reads, a Fuji read and a simulation
- **Symptom:** The nonce is computable from public data, so a garbage 65-byte signature passes everything up to the L1 pre-checks (P-052: 3 L1 calls). That is 10 requests per minute per IP per instance, aimed straight at the rate-limited managed L1 node.
- **Root cause:** In `frontend/src/server/pay.ts:85-117`, the L1 pre-checks run before the only signature check, which is the Fuji simulation.
- **Fix:** Either of these:
  - Move the simulation (Fuji, which validates the signature) before the L1 pre-checks.
  - Add a local `recoverTypedDataAddress` check for 65-byte signatures, with an ERC-1271 fallback when `from` has code.

### AF-7 (P3): /api/pay hits the L1 node directly with viem's default retries
- **Symptom:** When the L1 answers 429, one /api/pay request makes **4** node calls (P-080; viem `http()` retries 429). It skips `/api/l1`'s pacing, cool-down and cache. This works against the red line "a 429 can drop the relayer".
- **Root cause:** `frontend/src/server/platform.ts:30` (`http(l1Url)` with defaults).
- **Fix:**
  - Use `http(l1Url, { retryCount: 0 })`, or a `custom` transport that calls the shared `createL1Reader` instance, which needs a module-level reader shared by both routes.
  - Combine with AF-6.

### AF-8 (P3): a reverted simulation is cached for 10 s
- **Symptom:** A seller's write simulation (`hooks/useL1Write.ts:41`, `eth_call` with `from`) that reverts, for example before KYC or allowlist, keeps returning the revert for 10 s after the state is fixed (L-024).
- **Root cause:** `frontend/src/server/l1-read.ts:110-112` returns `HEAD_TTL` for reverts before the `from` rule at `:131` is reached.
- **Fix:** Check `req.method === "eth_call" && p[0]?.from` first and return 0.

### AF-9 (P3): the rate-limit key can be bypassed or reset
- **Symptom:**
  - (a) The key is the first `x-forwarded-for` entry. It is spoofable wherever the edge does not overwrite the header (R-P09). On Vercel the edge overwrites it, per the docs quoted in §1.3, so this is not demonstrated there.
  - (b) At 10 000 keys the whole map is cleared, which resets **every** window, the blocked caller's included (P-091). An IPv6 /64 gives unlimited distinct keys.
- **Root cause:** `frontend/src/server/rate-limit.ts:11` (`hits.clear()`) and `:23`.
- **Fix:**
  - Prefer `x-vercel-forwarded-for`, then `x-real-ip`, then the XFF first entry.
  - Normalise IPv6 to its /64.
  - On overflow, evict the oldest windows, or refuse unknown keys, instead of `clear()`.

### AF-10 (P3): stale answers are not marked
- **Symptom:** Answers up to 10 minutes old are served byte-identical to fresh ones, with no header (L-030). The UI cannot say "may be out of date", for example for an invoice status read while the node refuses.
- **Root cause:** `frontend/src/server/l1-read.ts:187,192` return `stale` as is; the route adds no marker.
- **Fix:** Have `answer()` return `{answer, staleMs}`. The route sets `x-ulak-stale: <max age s>` when any item is stale. viem ignores headers, so the UI would read the header with its own fetch, or the hook could pick it up through a transport `onFetchResponse`.

### AF-11 (P3): non-429 HTTP errors from the node are retried 5 times and reported as "busy"
- **Symptom:** A 400 with a JSON-RPC error body leads to 5 upstream calls (about 7.5 s of backoff), and the reply is -32005 "busy" (L-032). The node's real error is lost and its load is multiplied.
- **Root cause:** `frontend/src/server/l1-read.ts:157,171`: everything that is not `res.ok` is retried.
- **Fix:** Retry only on 429, 5xx and network errors. For other statuses, parse the body and return its `error` if present, otherwise -32603 once.

### AF-12 (P3): request body size checks
- **Symptom:**
  - /api/pay has no cap: a 1 MB body is parsed and then refused with 400, not 413 (R-P06).
  - /api/l1 compares `text.length` (UTF-16 units) to a byte limit, so a body of about 300 KB in 3-byte characters passes (R-L03).
  - The -32601 message echoes the whole method string, here 300 KB. It is JSON, so there is no XSS.
- **Root cause:** `frontend/src/app/api/pay/route.ts:20`, `frontend/src/app/api/l1/route.ts:20-21`, `frontend/src/server/l1-read.ts:224`.
- **Fix:**
  - Check `content-length`, then `Buffer.byteLength(text)` (or read the stream with a cap).
  - Give /api/pay a 16 KB cap.
  - Truncate the method name in the error to 64 characters.

### AF-13 (P2): no clickjacking protection or security headers on the signing pages
- **Symptom:** There is no `frame-ancestors`, `X-Frame-Options`, `Referrer-Policy` or `Permissions-Policy` anywhere (H-01). The live site sends only HSTS. Any site can frame `/pay/[id]` or `/seller` and overlay the "Pay" or "Cancel invoice" buttons.
- The wallet's own confirmation window is not frameable, which lowers the impact to an approval the user was tricked into starting. That is why this is P2 rather than P1. It is an explicit item in SON_ROTUS §6.
- **Root cause:** `frontend/next.config.ts` (no `headers()`); there is no `proxy.ts` and no `vercel.json`.
- **Fix:** Static headers in `next.config.ts` `headers()` for `source: "/:path*"`:
  - `Content-Security-Policy: frame-ancestors 'none'` (this directive **only**)
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()`
  - `X-Content-Type-Options: nosniff`
- **Keeping injected wallets working:**
  - Do **not** add `script-src` or `connect-src` now. A nonce CSP needs dynamic rendering and is "incompatible" with PPR (`node_modules/next/dist/docs/app/guides/content-security-policy.md:397`), and this app runs `cacheComponents` and `partialPrefetching`.
  - MV3 wallets inject in the MAIN world, which page CSP does not block. A strict `script-src` could still break wallets that add inline in-page scripts.
  - Wallet RPC traffic runs in the extension, so `connect-src` would only have to cover self, `/api/l1` and the Fuji RPC (`NEXT_PUBLIC_FUJI_RPC_URL`). That is not needed for clickjacking protection.
  - Leave `clipboard-write` alone: `CopyButton.tsx:14` and `SellerDashboard.tsx:265` use `navigator.clipboard`.
  - The only connector is `injected()` (`lib/wagmi.ts:10`; no WalletConnect, no Safe iframe app), so `frame-ancestors 'none'` breaks no supported wallet.

### AF-14 (P3): node error text is echoed in /api/pay errors and labelled as a revert
- **Symptom:** Measured for codes 3, -32000, -32603 and -32005: only **3 and -32603** are echoed (viem turns them into a revert carrying the node's message); -32000 and -32005 give viem's generic `shortMessage`. A node reply `{code:-32603, message:"upstream https://internal.example/SECRETKEY_L1 failed"}` to the L1 pre-check becomes 503 "Could not read the invoice on the Ulak L1: The transaction would revert: upstream https://internal.example/SECRETKEY_L1 failed" (P-082).
- The URLs the server itself configures are **not** leaked (P-080, P-081: viem `shortMessage` hides URL, body and stack). Text the node puts in a code 3 or -32603 error message is echoed, though, with the wrong "would revert" label.
- `/api/l1` passes node errors through by design, so the exposure is equal; hence P3.
- Related: the high-s revert reason `ECRecover: invalid signature 's' value` is not in `REVERTS` (`lib/errors.ts:5-28`), so the buyer sees it raw (P-050).
- **Root cause:** `frontend/src/server/pay.ts:96-105` uses `readableError` for RPC failures. `lib/errors.ts:47-50` decodes any `ContractFunctionRevertedError`, including one viem builds from a generic node error.
- **Fix:**
  - For `l1_unavailable` and `fuji_unavailable`, return a fixed text and log only the error class and code.
  - Keep `readableError` for the simulation.
  - Add the ECRecover string to `REVERTS` ("The signature is not valid for this payment.").

### Checked and not a defect
- The cache key excludes the id and cannot be poisoned (L-020, L-021, L-025).
- Error answers other than reverts are not cached (L-023).
- No upstream URL appears in /api/l1 replies (L-031).
- There are no CORS headers (R-L01).
- The 500 path is generic and logs nothing sensitive (R-P07).
- The send lock works (P-062).
- Cross-instance nonce clashes are a retryable 502 (P-063).
- Notes not tested:
  - viem fetches the platform nonce with `pending`. If `FUJI_RPC_URL` is a load-balanced public endpoint, a lagging backend can still give "nonce too low" inside one instance. That surfaces as the retryable 502 of P-063.
  - `platform()` caches a failed configuration for the life of the instance. That is harmless, because env does not change at runtime.
