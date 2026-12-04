# UI notes (feat/ui-postmark)

Logic-layer changes the Postmark UI needs but that this branch did **not** make (the logic layer
belongs to the one-way-bridge work). Format: file, change needed, why.

## Logic-layer items, status after merging `feat/one-way-bridge` (2026-12-04)

| Item | Status | Where |
| --- | --- | --- |
| One-way adapter (UlakGateway → ICM → UlakMinter → InvoiceBook) | ✅ Done in the bridge branch | `lib/bridge/oneway.ts`, `lib/bridge/teleporter.ts`; `getBridge()` picks it for `NEXT_PUBLIC_BRIDGE_MODE=oneway`. The receipt view needed no change. |
| What replaces ICTT `CallFailed` on one-way | ✅ Done | `decode.ts`: `kind: "treasury"` is ictt only; a failed one-way delivery is `executionFailed` (retryable on the L1), which `Outcome.tsx` already shows. |
| `describe()` refund text | ✅ Done | `lib/journey.ts` says "Queued: returns when the C-Chain exit opens." when refunds are not deliverable. The UI still does not render `describe()`. |
| Gateway / minter addresses and ABIs, proof reads | ✅ Done, plus one read added here | Bridge branch: `NEXT_PUBLIC_ULAK_GATEWAY`, `NEXT_PUBLIC_ULAK_MINTER`, `abi/ulakGateway.ts`, `abi/ulakMinter.ts`, `getBacking()` in `lib/data.ts`. This branch: `components/proof/useProofValues.ts` turns them into `ProofValues`, and reads the treasury live from the rewardManager precompile (`currentRewardAddress()` → `0xbd1f…f402`), so no treasury env var is needed. |
| `.env.example` in one-way mode | ✅ Done | `NEXT_PUBLIC_BRIDGE_MODE=oneway` with the live addresses. |
| One-way nonce at the `PayInvoice` call site | ✅ Ported in the merge | `nonceFor(payTarget, …)` replaces `payNonce`. |
| Authorization recipient in signing and in the summary | ✅ Ported in the merge | `payee: payeeOf(target)`; SigningSummary shows "UlakGateway 0x16A5…" in one-way mode. |
| L1 explorer ("Chain Not Found") | ✅ Done | `/l1/tx/[hash]` reads the receipt from the L1 RPC; every L1 tx link goes there; L1 addresses are text + copy; Builder Hub is a secondary link (`config/chains.ts`). |

## Open logic-layer need: L1 RPC rate limit (found 2026-12-04)

The managed L1 node (`managed-nodes.avax.network/…/rpc`) answers HTTP 429 after a burst of about 20
requests from one IP, and the 429 carries no `access-control-allow-origin`, so the browser reports it
as a CORS error and the read fails until viem / TanStack retries succeed. Seen in the Playwright runs
when pages load back to back (one /seller load alone reads KYC, ledger, balances and the proof).
A juror clicking quickly through /seller, /pay and /l1/tx can hit it. The view already cut its own
load (proof reads every 60 s, cached across pages). Still needed, outside the view: a batched L1
transport (`http(url, { batch: true })` in `lib/clients.ts` and `lib/wagmi.ts`, once the node is
confirmed to accept JSON-RPC batches) or a cached server read route, or a second RPC as fallback.

## Decisions in the view (no logic changed)

- **Unverified buyer:** `/api/pay` refuses with 409 `buyer_not_verified` before any USDC moves, so the pay button is disabled with that reason. The spec's "Pay anyway" is **not** shown, because it would only produce a refused request. If the API ever forwards such payments, add it back.
- **Refund copy:** everywhere "Queued: returns when the C-Chain exit opens." (`REFUND_QUEUED_TEXT` in `components/receipt/Outcome.tsx`). No "Refunded", no "Withdraw to C-Chain". The seller's withdraw success says "Paid out on Ulak L1."
- **/ops:** operators only (`InvoiceBook.isOperator`), read only, no "Send refund" (`InvoiceBook.refund` reverts `RefundBridgeUnavailable` on one-way). It also shows the live proof of backing. Rows with `done === true` would keep "Sent from Ulak · awaiting relay to C-Chain"; on one-way none can become `done`.
- **Failure placement on the receipt:** the reducer does not record where a failure happened, so `PayInvoice` keeps `failedAt` (signing vs submission). Failures after the C-Chain receipt are placed from `txHash`.
- **"Pay the remaining X"** resets the journey and signs `remaining` at once (one action). It skips the UI's Fuji balance pre-check; a short balance then fails at the API and shows the error outcome.
- **"Still relaying"** appears after 60 s in the relaying step (view timer); the state machine's own timeout (10 min) still drives "timeout".
- **Amounts** display with at least two decimals (`components/format.ts`); parsing and CSV still use `lib/amount.ts`.
- **/preview** is a development-only gallery of all states with placeholder hashes (`0x00…01`) and an "Example data" banner. Production builds return 404.

## Not tested

Real wallet signing and real RPC data (no contract addresses in this build, so `/seller`, `/pay/[id]` and `/ops` show "Not deployed yet"); Safari `-webkit-mask` (present in the built CSS); Firefox; screen reader pass. Page crossfade uses React `<ViewTransition>` (Next 16 docs: no config needed; Chromium 125+).
