# son_rotus · Findings

Severity: P0 money / security / data loss / demo-breaking / information that contradicts the chain ·
P1 wrong behaviour, stuck main flow, WCAG A/AA, serious performance · P2 friction, inconsistent copy,
minor a11y · P3 cosmetic.

Sources: `inv-contracts.md` (CF-*), `inv-api.md` (AF-*), `inv-frontend.md` (UF-*), `inv-scripts.md`
(SF-*), Phase 0 baseline and scans (this file). Each P0–P2 that is fixed follows the §8 loop: red
test first, root cause with file:line, two candidate fixes compared, variants, green suite, review.

## Triage (02:50)

| ID | Sev | Source | Symptom | Plan |
|---|---|---|---|---|
| F-001 | P0 | UF-1 | `/pay/N?tx=<hash of a payment to another invoice>` stamps invoice N as paid with that payment's outcome ("Keep this link as your receipt") and stores the hash for N in localStorage | fix (frontend) |
| F-002 | P1 | scan, UF-34 | Every visitor with a wallet extension: React #418 hydration error on `/seller` and `/ops`, and two buttons "Connect Injected" + "Connect MetaMask" | fix (frontend) |
| F-003 | P1 | CF-3, AF-1 | Two payments in flight can together exceed the open balance (the excess is queued as a refund that cannot leave, F-004); two identical requests both broadcast | fix (API in-flight reservation) |
| F-004 | P1 | CF-1 | Refunds queued in the deployed `InvoiceBook` (`Rail.Minter`) can never be sent: `refund` always reverts and nothing else moves them; the copy "Queued: returns when the C-Chain exit opens." is only true with a new InvoiceBook | README §8.1/§13 honest line; copy is a prior decision → user decision; contract fix on a branch |
| F-005 | P1 | UF-2 | `/pay/N` can get stuck with no way to pay (a resumed hash that never mines, or a refunded / failed / unknown outcome hides the pay panel; the hash stays in localStorage) | fix (frontend) |
| F-006 | P1 | UF-5 | `/l1/tx/<hash>` says the tx was never sent when the RPC fails (429/busy/timeout) — contradicts the chain | fix (frontend) |
| F-007 | P2 | CF-2 | A partial payment can leave 0 < remaining < 0.01 USDC: the invoice can never be completed or cancelled | fix (API + UI refuse such a partial) |
| F-008 | P2 | UF-4 | Rejecting the network switch / chain add is reported as "You cancelled the signature" | fix |
| F-009 | P2 | UF-7, UF-8 | False claims: "Only KYC-verified wallets can send transactions on Ulak L1."; "network fees paid by Ulak" under "Create an invoice" (sellers pay L1 gas) | fix copy |
| F-010 | P2 | UF-11 | "Your invoice number" (seller's free-text ref) vs "invoice number" (on-chain id) on the buyer side | fix copy |
| F-011 | P2 | AF-2, UF-12 | After a send error whose broadcast outcome is unknown, the API says "Your signature was not used; you can retry." | fix |
| F-012 | P2 | AF-13 | No clickjacking protection / Referrer-Policy / Permissions-Policy | fix (static headers) |
| F-013 | P2 | AF-3 | `/api/l1` forwards `eth_getLogs` of any block range and any answer size | fix |
| F-014 | P2 | baseline | Lighthouse mobile: `/l1/tx/<hash>` CLS 0.441 (desktop 0.194), `/pay/1` CLS 0.144 and LCP 4.9 s | investigate, fix CLS |
| F-015 | P2 | UF-3 | Sign button's loading state is unreachable and focus drops to `<body>` on click | fix if time |
| F-016 | P2 | UF-6 | No distinct busy state; `/pay` read error has no Retry | fix if time |
| F-017 | P2 | AF-4 | `/api/l1` per-IP limit counts HTTP requests, not batch items | fix if time |
| F-018 | P3 | UF-13, scan | `/pay/[id]`, `/seller`, `/ops` reuse the landing title; no OG / Twitter / theme-color | Phase 4 candidate |
| F-019 | P3 | UF-14, scan | Next's default unstyled 404; no `error.tsx` | Phase 4 / P3 |
| F-020 | P3 | UF-15 | No print stylesheet for the receipt | Phase 4 candidate |
| F-021 | P3 | baseline | `npm run typecheck` fails on a fresh clone (README order: test, typecheck, build) | fix (script) |
| F-022 | P2 | CF-5 | Anyone holding a signed authorization can call `UlakGateway.pay` directly and skip the API checks | README §8.1 line (contract frozen) |
| F-023 | P3 | CF-6 | `setRequiredGasLimit` has no upper bound (owner-only) | README §8.1 line |
| F-024 | — | SF-* | relayer / scripts (pending) | — |

Other P3 items (UF-9, UF-10, UF-16…UF-39, AF-5…AF-12, AF-14, CF-7…CF-14) stay listed in the
inventories; handled after Phase 4 if time allows.

## Live transactions (son_rotus, budget §0)

| # | Chain | What | Tx |
|---|---|---|---|
| 1 | L1 | KycGate.setVerified(son_rotus seller) via `access.sh grant` | `0xc0ec7dac738d9296438df4a164a8e24ca8adb38aafa17e8c0d201b8cd837cd37` |
| 2 | L1 | txAllowList.setEnabled(son_rotus seller) via `access.sh grant` | `0x56b1cf7b70d88659006ed8205dcd522d199609ea49fc690e7d7c05ec9dc092d4` |
| 3 | L1 | KycGate.setVerified(son_rotus buyer) (KYC only, D-10) | `0x8411dd280ff05fbd6ee9aa9379d5d8e7ab33fdcda17794b72c266f67232b62a7` |
| 4 | L1 | deployer → seller 0.01 native (gas) | `0xee1182973edc19529afbf3e9db177d709c57ae9f118afe4ad622132628c2b398` |
| 5 | Fuji | deployer → buyer 0.12 USDC (funding, not a payment) | `0xd148299ca5f8f4c638af6d91d26ceda899ce5a89bcbbd5e1875a343349e5fd5f` |
| 6 | Fuji | deployer → unverified buyer 0.02 USDC (funding) | `0xda113b8c26448c9d83aef1071378998035783c4a368720ab8b2b9b00898329a9` |
| 7 | L1 | seller creates invoice 4, 0.10 USDC, ref "son_rotus test" (through `/seller`, real signature) | `0x168e80c2a62e752522ab20d398d7e932871e4a636ad3b2cd79797533d4f00010` |
| — | API | unverified buyer, real signature, 0.01 USDC → 409 `buyer_not_verified`, USDC unchanged | (no tx) |
| 8 | Fuji | payment 1: 0.04 USDC (buyer signs once in `/pay/4`; platform submits) | `0x56912752a972fd9ae84b18563716d318ece64e88c3305eb0ee105dc3f3b64832` |
| 9 | L1 | relayer delivers payment 1: invoice 4 Partial (journey resumed after a reload with `?tx=`) | `0xd0e222d583dc77d085b169b6dacd072dd4d45daae8c7d00009abe34060311d0f` |
| — | API | overpayment 0.07 against 0.06 open, real signature → 409 `overpayment`, USDC unchanged | (no tx) |
| 10 | Fuji | payment 2: 0.06 USDC with "Pay the remaining 0.06 USDC" | `0x01d58ca3b007b9d20aba5ba751c0596b8cb27e549ba91eec69e14b23b0ca71ad` |
| 11 | L1 | relayer delivers payment 2: invoice 4 **Paid** ("Paid in full") | `0xaefec240a73ac8446b6dc879426d0299a470d06927eba9d95e5115d30de74a52` |
| 12 | L1 | seller withdraws 0.10 on `/seller` ("Paid out on Ulak L1.") | `0x146affe7685b97c2099bb0686237118957ad7c5706b6a9cef8a03c4c3354f517` |

Budget used: Fuji payments 2 of 8 (0.10 of 0.20 USDC); L1 transactions 6 of 12 (#1–4, #7, #12). Each
pay cost 216,457 / 216,437 gas at 160 wei (Fuji): the platform's 0.05 AVAX covers far more than 30
payments even at 25 gwei (0.0054 AVAX each → 9; at the observed 160 wei → millions). After the run
(`evidence/invariants-after-live.json`): paid = minted = 1,120,000 usdc6, locked 6,119,947 = gateway
USDC, supply 6,119,946,704,999,946,705 wei ≤ locked × 1e12, book 1.02e18 = credit 1,020,000 + 0
refunds. All four invariants hold.

## Fixes (Phase 3, §8 loop)

Independent review of F-001/002/003/005/006 (commits 17b4846…8999e44): no blockers; its should-fix
items (reservation identity on release, a 4xx/429 is not an ambiguous send, a rejected `?tx=` must not
erase the stored hash) were fixed in a15438d. Items it raised that stay as they are, on purpose:
the in-flight registry is per server instance (like the rate limit; on Vercel two instances can each
accept, so F-003 is closed on one instance and narrowed, not eliminated, on many), and
"This is not my payment: start over" can discard a slow real payment's receipt link (the hash is
still in the C-Chain explorer and the receipt page keeps polling until the button is pressed).

| ID | Status | Red test | Root cause | Candidates (chosen: **bold**) | Variants checked | Commit |
|---|---|---|---|---|---|---|
| F-001 | fixed | `e2e/tests/regressions.spec.ts` F-001 (red on :3100, green on :3500); `paid-invoice.test.ts` | `useJourney.ts` resumed any well-formed `?tx=`; `teleporter.ts` `findOutcome` matches the message id only; nothing compared the paid invoice id | A: compare in `PayInvoice` after the outcome. **B: decode `PaymentSent` from the Fuji receipt (`paidInvoiceIdFromLogs`) and drop a foreign/non-payment hash before any outcome is read** | localStorage path (same code), ictt and oneway ABIs, reverted receipts, no other `?tx=` reader | 17b4846 |
| F-002 | fixed | F-002 ×3 in regressions.spec.ts | `ConnectButton` rendered the connector list: server 1 (`injected`), browser 2 (+ EIP-6963) → #418 and "Connect Injected" | A: `suppressHydrationWarning` / mount flag (list still jumps). **B: first render always one "Connect wallet"; choose on click** | `/seller`, `/ops`, two wallets, no wallet | fe6b19f |
| F-003 | fixed (per instance) | `pay.test.ts` in-flight block (+ P-061) | `handlePay` read the open balance from the L1 only, which lags the Fuji tx | A: re-read the L1 after sending. **B: per-invoice reservation registry (`inflight.ts`) + same-signature guard** | refusal paths release; refunded payment expires by TTL; concurrent requests | 0acb94e, a15438d |
| F-005 | fixed | F-005 e2e (fake clock) | no way out of `timeout`(submitted) / non-applied outcomes | A: auto-reset after N min. **B: explicit button, only where nothing real is bridging** | refunded/failed/unknown outcomes | 51906f3 |
| F-006 | fixed | `receipt.test.ts` | `.catch(() => null)` turned every RPC error into "no receipt" | **`readReceipt` (null only for receipt-not-found)** | other `getTransactionReceipt` calls throw and retry | 8999e44 |
| F-007 | fixed | `pay.test.ts`, `amount.test.ts` | partial payment could leave 0 < rest < 0.01 | API + form share `unpayableRest` | — | 0acb94e, c83c76c |
| F-008 | fixed | `chain-switch.test.ts` | `ensureChain` rethrew the wallet's 4001 | `NetworkSwitchRejectedError` | seller L1 writes use the same path | 6405e01 |
| F-009/010 | fixed (copy) | — | see triage | — | grep for the strings | 162e5f2 |
| F-011 | fixed | `pay.test.ts` (timeout, 429), P-064, P-070, P-080, P-082 | blanket "you can retry"; node text echoed; viem retried 429 ×3 | distinct codes, generic messages, `retryCount: 0` | | 0acb94e, 8dd6a65 |
| F-012 | fixed | `headers.test.ts` | no headers | static headers (no script CSP: needs nonces) | | e4eac69 |
| F-013 | fixed | `l1-read.hardening.test.ts` L-010/011/024/032 | no filter/size limit; simulation revert cached | address + 10,000-block cap; 3 MB answer cap; no cache for `from` simulations; node 4xx passed on | | 8d0c7f7 |
| F-014 | partly | CLS probe (PerformanceObserver) | receipt loads after first paint | `/l1/tx`: min-height 0.44→0.11 (mobile), 0.19→0.02 (desktop). `/pay/N`: reserving height made mobile worse (0.16 vs 0.12), reverted, left open | | 9305753 |
| F-017 | fixed | R-L03/R-L04/R-P06, P-091 | char count vs bytes; batch = 1 request; `clear()` at key cap | byte limits, per-item cost, evict non-blocked | | 8dd6a65 |
| F-021 | fixed | — | typecheck needs generated route types | `next typegen && tsc --noEmit` | | 3961a4a |
| UM-1 | fixed | UM-1 e2e (320 px) | grid tracks `max-content 1fr`, unbreakable span | `minmax(0,1fr)`, wrap | | 003d84d |
| SF-3/4/7/12 | fixed | fake-endpoint smoke run | see inv-scripts.md | | | e62e7ea |
| F-015 | fixed | `fork-focus.spec.ts` ×2 (`--project fork`: local anvil forks with an Open invoice and a KYC-verified buyer) | "Sign & pay" moves the journey to `signing`, which unmounts the pay panel with the focused button: focus fell to `<body>`, and the button's loading state could never show | A: keep the pay panel mounted while signing. **B: focus the heading of the panel that replaces it (receipt after Sign, pay panel after Try again / start over / a rejected signature), only after a user action** so a resumed `?tx=` does not take focus | reject, 4100 failure → Try again, closed invoice panel; after review: Sign & pay again from a failed receipt and "Pay the remaining" (the target is now named by the action and focused only if the focused element was removed), a rejected connect no longer leaves the ConnectButton flag set, modified clicks do not leave the /#pay focus flag | (this pass) |
| UM-4 | fixed | regressions.spec.ts UM-4 ×4 | (a) `Connect wallet` and `Disconnect` replace each other, so the focused button unmounts; (b) a client navigation to `/#pay` opens the field but focus stays on `<body>` | **(a) ConnectButton focuses its new button after a click in it; (b) the link the user clicked ("Try another invoice", header "Pay an invoice" on another page) leaves a one-shot sessionStorage flag, the landing focuses the field only then** (a typed `/#pay` URL still does not take focus) | typed URL, reload, same-page header link | (this pass) |
| UM-5 | fixed | regressions.spec.ts UM-5 | the hero disclosure was an `<a href="#pay">` with `aria-expanded` | **`<button type="button">`** | Space, Enter | (this pass) |
| UM-10 | fixed | regressions.spec.ts UM-10 | forced colors repaint every nav link's transparent underline, so `aria-current` was invisible | **`@media (forced-colors: active)`: Canvas for others, Highlight for the current link** | | (this pass) |
| UM-11 | fixed | regressions.spec.ts UM-11 | header connect buttons were 38 px | **44 px like every main action** | | (this pass) |
| Docs | corrected | — | README §4 / `hackathon.json` said "three browsers" (Firefox never launched); "relayer restarts are not hourly" was written from a 01:31 UTC reading taken for 04:31 UTC (TRT/UTC mix-up), the restarts are hourly; fee burn vs treasury clarified (burnt before the reward address was set); `src/` coverage re-measured at 100% | — | — | (this pass) |

Still open (decisions or time): F-004 (contract: nothing in the deployed InvoiceBook can send a queued
refund; README §8.1 line + user decision), SF-1 (relayer restarts hourly; needs a Fuji RPC that accepts
200-block `eth_getLogs`, user decision, relayer may not be touched), F-016, F-018–F-020 (done since),
UM-6…UM-9 (UM-3, UM-4, UM-5, UM-10, UM-11 fixed later), L-030/L-040 (skipped tests), P-052 (accepted).
