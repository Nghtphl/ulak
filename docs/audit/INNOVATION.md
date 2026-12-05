# son_rotus · Phase 4: innovation candidates

Method: candidates come from the hackathon criteria (HACKATHON.md: Technical Execution & Security 25 %,
Market Need 20 %, Avalanche Integration 20 %, Business 10 %, UI/UX 10 %, Pitch 10 %, Innovation 5 %),
the two-chain structure (Fuji C-Chain → Ulak L1), the open findings, `frontend/NOTES-ui.md` (Postmark
identity), and platform features in the installed Next.js 16.5 docs (metadata API, `next/og`,
`not-found`/`error` files, View Transitions, print CSS). No live web research was done in this phase.

Hard filters (all candidates): no contract change or new chain tx; no new required env var; no URL,
flow or signature-format change; reverts with one `git revert`; no loss of a11y/performance baseline;
no fake data; §4 tools only (no new runtime dependency); fits the Postmark identity.
Score /100: jury 30, user value 20, low risk 20, correctness/verifiability 10, low effort 10, low maintenance 10. Threshold 75.

## Backend / product (15)

| # | Candidate | Score | Result |
|---|---|---|---|
| P1 | Real delivery time on the receipt from block timestamps ("Fuji block → Ulak L1 block: 4 s") | 82 | **selected** |
| P2 | Live status page read from chain (last delivery, in-flight, backing) | 70 | not taken: needs new reads on the rate-limited L1 node and a new page; the reserve strip already shows backing |
| P3 | Accounting CSV with both chains' tx hashes | 52 | not taken: the L1 event does not carry the Fuji tx hash; deriving it needs one Fuji log scan per row |
| P4 | CSV ISO 8601 UTC time | — | already there (`time_utc`) |
| P5 | `/api/health` for the jury | 58 | not taken: exposes platform key balance or nothing useful; adds an unauthenticated endpoint |
| P6 | Receipt "verify yourself" `cast` commands per payment | 66 | not taken: `/l1/tx` already has "Check it yourself" for the L1 side |
| P7 | Webhook / email on payment | 20 | filtered: new service, new env |
| P8 | Idempotency key for `/api/pay` | 61 | not taken: same-signature guard (F-003) covers the real double-send |
| P9 | Server-side signature pre-check (ecrecover) | 55 | not taken: needs the USDC domain read; the simulation already refuses a bad signature |
| P10 | Seller-side payment notification by polling | 45 | not taken: extra RPC load on the L1 node |
| P11 | Persisted in-flight registry (KV) | 40 | filtered: new infrastructure |
| P12 | Multi-invoice batch payment | 15 | filtered: contract change |
| P13 | Refund sending | 10 | filtered: contract change (F-004) |
| P14 | JSON receipt download | 60 | not taken: duplicates the CSV |
| P15 | Rate-limit headers on `/api/l1` | 50 | not taken: little value for the demo |

## Frontend (15)

| # | Candidate | Score | Result |
|---|---|---|---|
| U1 | Per-page titles + dynamic `/pay/[id]` title (id only, no chain read) | 84 | **selected** |
| U2 | Brand share card via `next/og` (no invoice data) | 78 | **selected** |
| U3 | Printable receipt (print stylesheet) | 80 | **selected** |
| U4 | Styled `not-found` and `error` pages | 79 | **selected** |
| U5 | Skip link | 77 | **selected (a11y fix UM-3, counts as the 4th)** |
| U6 | Dynamic `/pay/[id]` share card with amount/seller | 62 | not taken: needs server reads in an image route (L1 429 risk) and would show data that can be stale |
| U7 | Copy-all "verify" block on `/pay` | 58 | not taken: duplicates the journey links |
| U8 | Skeleton loaders for the invoice | 56 | not taken: F-014 showed reserving height can raise CLS |
| U9 | Dark mode | 35 | filtered: breaks the Postmark identity baseline |
| U10 | Confetti on paid | 20 | filtered: off-identity, reduced-motion cost |
| U11 | QR code of the pay link | 60 | not taken: needs a QR library (§4: no new runtime dependency) |
| U12 | Web Share button | 57 | not taken: little value on desktop, the link already has Copy |
| U13 | Toast on copy | 40 | not taken: the button already changes its label |
| U14 | Animated journey | 45 | not taken: motion budget, reduced-motion testing cost |
| U15 | Locale-aware number formatting | 48 | not taken: USDC amounts use "." everywhere on purpose (parser) |
