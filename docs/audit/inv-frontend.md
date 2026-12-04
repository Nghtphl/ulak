# Frontend static inventory (son_rotus §5.3 / §7)

Scope: `frontend/src` on branch `son-rotus`, read statically (no dev server, no chain calls). All paths below are relative to `frontend/src/`. Line numbers are from the files as of this audit.
Companion files: `docs/audit/COPY.md` (every user-visible string, glossary, claims). Dynamic verification (Playwright, axe, Lighthouse) is still to do; items marked **verify** need it.

Conventions
- **U-NNN** = one page × state test ID. **E-NNN** = one interactive element. **UF-N** = candidate finding (severity is a guess: P0 data/money loss or false proof, P1 broken core flow or misleading the user about money, P2 wrong/missing state or false copy, P3 polish/a11y/meta).
- "Renders" = component and `file:line`; "Trigger" = the condition in code.
- All pages share `app/layout.tsx` (header, `<main>` in a React `<ViewTransition>`, footer) and `Providers` (wagmi + TanStack Query, `retry: 1`, `refetchOnWindowFocus: false`, `components/Providers.tsx:8`).

## 1. Routes

| Route | File | Kind | Metadata (title / description) | Notes |
|---|---|---|---|---|
| `/` | `app/page.tsx` | server page, client islands (`PayLookup`, `LiveProofGrid`, `Reveal`) | root: "Ulak · USDC invoices, one signature" / "B2B invoice collection on Avalanche…" (`app/layout.tsx:14-17`) | |
| `/pay/[id]` | `app/pay/[id]/page.tsx` | server page → client `PayInvoice` in `<Suspense>` + `LiveReserveStrip` | inherits root title + description | soft 404 for bad / unknown ids (HTTP 200) |
| `/seller` | `app/seller/page.tsx` | `RequireDeployed` → client `SellerDashboard` + `LiveReserveStrip` | inherits root | |
| `/ops` | `app/ops/page.tsx` | `RequireDeployed` → client `OpsDashboard` | inherits root | operators only, read only |
| `/l1/tx` | `app/l1/tx/page.tsx` | server page + client `L1TxLookup` | "Ulak L1 transactions · Ulak" (`:7`), root description | target of `hackathon.json` l1.explorer |
| `/l1/tx/[hash]` | `app/l1/tx/[hash]/page.tsx` | server page → client `L1Tx` in `<Suspense>` | "Ulak L1 transaction · Ulak" (`:5`), root description | soft 404 for bad hash |
| `/preview` | `app/preview/page.tsx` + `PreviewStates.tsx` | dev-only gallery | inherits root | `notFound()` in production (`page.tsx:7`) |
| `POST /api/pay` | `app/api/pay/route.ts`, `server/pay.ts`, `server/platform.ts` | route handler | n/a | rate limit 10/min/IP |
| `POST /api/l1` | `app/api/l1/route.ts`, `server/l1-read.ts` | route handler | n/a | rate limit 600/min/IP |
| not found | none (`app/not-found.tsx` absent) | Next default | Next default | UF-14 |
| error | none (`error.tsx` / `global-error.tsx` absent) | Next default | | UF-14 |
| favicon | `app/favicon.ico` (15,086 B, 3 sizes, added in scaffold commit `de2d0a9`) | | | UF-16 |
| robots / sitemap / OG image / manifest / icon / apple-icon | none | | | UF-13 |

## 2. Page × state inventory

### 2.0 Global chrome (every route)

| ID | State | Renders (file:line) | Trigger |
|---|---|---|---|
| U-001 | Header fallback while pathname streams | `SiteHeaderFallback`, `components/site/SiteHeader.tsx:50-65`; mounted at `app/layout.tsx:24` | Suspense around `SiteHeader` (uses `usePathname`). No `aria-current`, no connect button, no operator link. |
| U-002 | Header, visitor / non-operator | `SiteHeader.tsx:16-46` | `isOperator` falsy (`useIsOperator`, `components/site/useIsOperator.ts:9-18`) |
| U-003 | Header, operator connected | `SiteHeader.tsx:37-41` adds "Refund queue" | `InvoiceBook.isOperator(address) === true` |
| U-004 | Header connect button visible | `SiteHeader.tsx:14,43` | path starts with `/seller` or `/ops` only (landing and `/pay` have none in header) |
| U-005 | Connect idle, one connector | `components/ConnectButton.tsx:26-33` "Connect wallet" | `connectors.length === 1` |
| U-006 | Connect idle, several EIP-6963 wallets | `ConnectButton.tsx:31` "Connect {name}" per connector | `connectors.length > 1` (wagmi `injected()` + `multiInjectedProviderDiscovery`, `lib/wagmi.ts:10-11`) — **verify** whether a generic "Connect Injected" shows next to "Connect MetaMask" (UF-34) |
| U-007 | Connecting | `ConnectButton.tsx:29-31` "Connecting…", all connect buttons disabled, `aria-busy` | `useConnect().isPending` |
| U-008 | No wallet installed | `ConnectButton.tsx:34-38` "No browser wallet found. Install MetaMask or Core." `role=alert` | connect error `name === "ProviderNotFoundError"` |
| U-009 | Connect rejected / other error | `ConnectButton.tsx:36` `readableError` → "You rejected the request in the wallet." or viem shortMessage | other connect error |
| U-010 | Connected | `ConnectButton.tsx:14-24` short address `0x1234…abcd` (`title` = full) + "Disconnect" | `status === "connected"` |
| U-011 | Footer | `components/site/SiteFooter.tsx:1-13` | always |
| U-012 | Reduced motion | `hooks/useReveal.ts:11` returns early; `styles/postmark.css:320-324` kills animations/transitions/view transitions | `prefers-reduced-motion: reduce` |
| U-013 | Reveal-on-scroll | `useReveal.ts:12-27`; `.reveal-wait` `postmark.css:243-244` | only `.reveal` elements below the first screen, after hydration |

### 2.1 `/` landing

| ID | State | Renders (file:line) | Trigger |
|---|---|---|---|
| U-014 | Default | `app/page.tsx:8-98`: hero h1, lead, `PayLookup`, example receipt (figure + "Example receipt" caption), "How it works" 4 steps, "On-chain proof" | always |
| U-015 | Pay form closed | `components/PayLookup.tsx:72-77` form `hidden` | initial; no `#pay` hash |
| U-016 | Pay form opened by click | `PayLookup.tsx:55-65` → `openAndFocus` `:26-34` (focus input, scroll to center, smooth unless reduced motion) | click "Pay an invoice" (hero) or header "Pay an invoice" on `/` (`SiteHeader.tsx:28-32` dispatches `ulak:open-pay`) or `hashchange` to `#pay` (`:40`) |
| U-017 | Pay form opened on load from `/#pay` | `PayLookup.tsx:39` open, no focus | landing reached via `/#pay` (header link from another page, "Try another invoice") |
| U-018 | Pay form invalid input | `PayLookup.tsx:81-86`, message `:111-113` (`aria-live=polite`), input `aria-invalid` | `parseInvoiceInput` null (`:8-12`): empty, text, `-1`, `0x1`, 21+ digits, a seller ref such as `INV-7` |
| U-019 | Pay form valid | `PayLookup.tsx:87` `router.push('/pay/{id}')` | `12`, `#12`, any string containing `/pay/12` followed by `/ ? #` or end (host is ignored, `:10`); leading zeros kept (`007`) |
| U-020 | Proof loading | `components/proof/ProofGrid.tsx:25` "Reading…"; sentence `proof.ts:30` | `useProofValues` queries pending (`components/proof/useProofValues.ts:55-56,69-70`) |
| U-021 | Proof not deployed | `ProofGrid.tsx:25` reason "Not deployed in this build." (`useProofValues.ts:52`) | no `ulakGateway`/`ulakMinter` address or no L1 RPC (`:26`); treasury only needs L1 RPC (`:67`) |
| U-022 | Proof read error (incl. 429 / busy) | `ProofGrid.tsx:24-25` "Could not read" `role=alert` | query error after 1 retry |
| U-023 | Proof fully backed | `proof.ts:27` "Every USDC on Ulak L1 is backed by USDC locked on C-Chain." + values + "Read live on Ulak L1, block #N" (`ProofGrid.tsx:12`) + "UlakGateway on Snowtrace ↗" | locked ≥ supply |
| U-024 | Proof short | `proof.ts:28` "Backing: X of Y USDC locked on C-Chain." + `ProofGrid.tsx:44` "Collateral pending: Z USDC not locked yet." | supply > locked |
| U-025 | Proof mixed (one ok, one error) | `proof.ts:30` generic sentence | only one of locked/supply ok |
| U-026 | JS disabled | `PayLookup.tsx:77` form stays `hidden`; `#pay` anchor targets a hidden element | no JS — the "Pay an invoice" path is dead without JS |

### 2.2 `/pay/[id]`

ID validation is `PayInvoice.tsx:39` `/^\d{1,20}$/`; the contract's `getInvoice` returns a zero struct for unknown ids (`contracts/src/InvoiceBook.sol:376-378`, no revert), so unknown ids reach `status === 0`.

| ID | State | Renders (file:line) | Trigger |
|---|---|---|---|
| U-027 | Route suspense | `app/pay/[id]/page.tsx:8` "Loading…" | params promise pending |
| U-028 | Malformed id: non-numeric (`abc`) | `PayInvoice.tsx:39` → `NotFound` `:51-61` h1 "Invoice not found", "This is not a valid invoice number.", link "Try another invoice" → `/#pay` | regex fails. HTTP 200 (UF-14) |
| U-029 | Malformed id: negative (`-1`) | same as U-028 | regex fails |
| U-030 | Malformed id: hex (`0x1`) | same as U-028 | regex fails |
| U-031 | Malformed id: decimal / spaces / unicode digits (`1.5`, `%201`, `１２`) | same as U-028 | regex fails (JS `\d` is ASCII only) — **verify** Next decodes `%20` before the check |
| U-032 | Malformed id: 21+ digits, incl. > uint256 (79 digits) | same as U-028 | `{1,20}` cap; note 21–78 digit ids are valid uint256 but refused (harmless: ids are small) |
| U-033 | Id `0` | `PayInvoice.tsx:115` NotFound "There is no invoice with this number on Ulak L1. Check the link your seller sent." | `inv.status === 0` (ids start at 1, `InvoiceBook.sol:115`) |
| U-034 | Unknown id (≥ nextInvoiceId) | same as U-033 | zero struct |
| U-035 | Leading zeros (`007`) | normal page with h1 "Invoice #007" (`:199`), query key `["invoice","007"]`, storage key `ulak:pay:007` | regex accepts; `BigInt("007") = 7n` (UF-17) |
| U-036 | Not deployed / bridge off | `PayInvoice.tsx:40-47` h1 "Pay invoice #N" + `Disabled` (`components/State.tsx:30-37` "Unavailable") with reason from `lib/bridge/index.ts:12` or `config/contracts.ts:46,50` | no L1 RPC, or missing InvoiceBook / UlakGateway / UlakMinter (oneway) / PayRouter etc. (ictt), or missing KycGate. The `!l1Client` arm at `:40` is unreachable and would print a wrong reason (UF-18) |
| U-037 | Loading invoice | `PayInvoice.tsx:99-107` h1 "Invoice #N" + `Loading` "Loading the invoice from Ulak L1…" (`State.tsx:4-9`, `role=status`) | `invoice.isPending` |
| U-038 | Invoice read error (RPC down, `/api/l1` 429 / −32005 busy, 503) | `PayInvoice.tsx:108-114` `ErrorBox` "Could not read the invoice on Ulak L1." + `<details>` "Details" with raw viem text (`State.tsx:11-26`) | `invoice.isError`. No Retry button; no distinct "busy" wording (UF-6) |
| U-039 | Background refetch fails after data was shown | same early return replaces the whole page, including an in-flight receipt, until the next 15 s refetch succeeds | `refetchInterval: 15_000` (`:76`) + TanStack v5 sets `status: "error"` on refetch error while keeping data — **verify** (UF-6) |
| U-040 | Open, no wallet | pay panel `:234-290`: `ConnectButton`, amount prefilled with remaining, SigningSummary, button disabled, reason "Connect a wallet to pay." (`:123-124`, shown by `components/form/Button.tsx:40-44`) | `status !== "connected"` |
| U-041 | Partial invoice (status 2) | stamp "Partially paid" (`components/receipt/Stamp.tsx:5`), due = remaining, pay panel as U-040 | `inv.status === 2` |
| U-042 | Seller KYC checking | `KycBadge` "Checking KYC…" (`components/form/KycBadge.tsx:6`) under "From" (`:195`) | `sellerKyc` pending |
| U-043 | Seller not KYC-verified | note `role=alert` `:248-253` + blocker `:121-122` | `sellerKyc.data === false` |
| U-044 | Wallet connected, buyer KYC checking | badge "Checking KYC…" (`:239`); button enabled if no other blocker | `buyerKyc` pending (buyer can sign before the KYC read returns; API refuses with 409) |
| U-045 | Buyer not KYC-verified | note `role=alert` `:242-247` + blocker `:125-126` | `buyerKyc.data === false` |
| U-046 | Buyer verified, balance shown | badge "KYC verified", "Fuji USDC X.XX" (`:240`) | reads ok |
| U-047 | Amount cleared | no field error (`:260` needs non-empty text), button reason "Fix the amount first." (`:127-128`) | `text === ""` |
| U-048 | Amount invalid | field error (`components/form/AmountInput.tsx:42-44`) from `lib/amount.ts:17-28`; reason "Fix the amount first." | bad format, > 6 decimals, negative, < 0.01, > open balance or > 10,000 USDC cap (`:95-96`) |
| U-049 | Partial amount hint | `AmountInput.tsx:45-47` "Partial payment. X USDC will still be due." (`PayInvoice.tsx:261`) | 0 < amount < remaining |
| U-050 | Balance too low | reason "Your Fuji USDC balance (X) is too low." (`:129-130`) | `balance.data < amount` |
| U-051 | Ready | "Sign & pay X USDC" enabled (`:273-283`) | no blocker |
| U-052 | Wrong network (wallet not on Fuji) | no visible state before click; on click `walletOn` → `ensureChain` switches, or adds then switches (`lib/wallet-client.ts:10-20`, `lib/chain-switch.ts:40-58`) | wallet chain ≠ 43113 |
| U-053 | Signing (wallet prompt open) | pay panel **unmounts** (`tracking` true at `:118`, panel guard `:234`); receipt section `:292-326` shows Journey line 1 active "Confirm the signature in your wallet…" (`components/receipt/Journey.tsx:31-33`). Button loading text "Waiting for your signature…" (`:280`) is never visible (UF-3) | `SIGN_REQUESTED` (`:137`) |
| U-054 | Signature rejected | panel returns with `role=status` "You cancelled the signature in your wallet. Nothing was sent and nothing was charged." (`:284-288`); journey hidden (`:186`) | `isUserRejection` (`:164`) — also fires when the user rejects the **network switch/add** (UF-4) |
| U-055 | Signing failed (not a rejection) | Journey line 1 "!" with error (`Journey.tsx:34-35`), `FailedOutcome` "Payment not completed" + "Try again" (`components/receipt/Outcome.tsx:92-104`), focus moved there | `walletOn` / `readUsdcDomain` / `signTypedData` throws: e.g. "The wallet is still on chain N." (`chain-switch.ts:57`), "USDC domain mismatch…" (`lib/domain.ts:30`), "The wallet is not connected." (`wallet-client.ts:14`) |
| U-056 | Submitting to `/api/pay` | Journey line 2 active "Ulak is submitting your signature…" (`Journey.tsx:45-46`) | stage `signed` |
| U-057 | `/api/pay` refused | line 2 "!" + FailedOutcome with the API `error` text (`lib/bridge/teleporter.ts:39-40`) | any non-2xx: see U-142…U-154; non-JSON body → "Payment API error (N)" |
| U-058 | Submitted, waiting C-Chain receipt | line 2 Snowtrace tx link + " · waiting for confirmation" (`Journey.tsx:39-42`); `?tx=` added to URL and stored in localStorage (`hooks/useJourney.ts:27-35`) | stage `submitted`, polling every 5 s (`useJourney.ts:40-58`) |
| U-059 | C-Chain receipt slow (> 2 min) | " · Taking longer than usual. This page keeps checking." (`Journey.tsx:42`) | `TICK` → `timeout` (`lib/journey.ts:37-40,79-82`); no reset button (UF-2) |
| U-060 | C-Chain tx reverted | failed: "The C-Chain transaction reverted." (`journey.ts:74`) + FailedOutcome | receipt status reverted |
| U-061 | No Teleporter message in tx | failed: "No cross-chain message in the C-Chain transaction." (`journey.ts:75`) | receipt has no `SendCrossChainMessage` to the L1 (`lib/bridge/decode.ts:11-27`), e.g. an unrelated `?tx=` hash |
| U-062 | Relaying | line 3 active "Avalanche ICM is carrying the payment to Ulak…" (`Journey.tsx:54`) | stage `relayed`, polling `findOutcome` every 5 s (`useJourney.ts:61-78`) |
| U-063 | Still relaying (> 60 s) | "Still relaying. You can close this page and come back with the same link." (`Journey.tsx:15-16,28,53`) | view timer |
| U-064 | Relay timeout (> 10 min) | same text as U-063 (`Journey.tsx:28`) | `timeout` in `relayed`; keeps polling; no reset button (UF-2) |
| U-065 | Recorded: paid in full | line 4 L1 tx link (`/l1/tx/…`), Outcome "Paid in full" / "Invoice #N is paid. Keep this link as your receipt." (`Outcome.tsx:38-46`), focus moved to it; invoice refetched (`PayInvoice.tsx:88-90`) | `applied.status === 3` |
| U-066 | Recorded: partial | "X USDC received" / "Y USDC is still due on invoice #N." + "Pay the remaining Y USDC" + "Pay a different amount" (`Outcome.tsx:42-48,77-86`) | applied, not paid, remaining > 0 |
| U-067 | Recorded: partial but later payments finished it | "Later payments settled the rest: invoice #N is now paid." (`Outcome.tsx:49`) | resumed older payment; `remainingAfter = min(afterEvent, remaining)` (`PayInvoice.tsx:182-183`) |
| U-068 | Recorded: overpayment | applied text + " X USDC extra went to the refund queue (reason: Overpayment). Queued: returns when the C-Chain exit opens." (`Outcome.tsx:50`) | applied + `RefundQueued` in same tx (API normally refuses overpayment, `server/pay.ts:92`; possible on a race) |
| U-069 | Recorded: refunded (nothing applied) | line 4 "!", Outcome "Payment not applied: refund queued" + reason sentence with raw enum (`Outcome.tsx:53-58`) | only `RefundQueued` (KYC revoked / invoice closed between API check and delivery). No action button (UF-2) |
| U-070 | Recorded: treasury (ictt only) | "Delivered to the Ulak treasury" (`Outcome.tsx:59-62`) | `CallFailed` from NativeTokenRemote; unreachable in oneway |
| U-071 | Recorded: execution failed | "Not executed on Ulak L1" / "…It can be retried there." (`Outcome.tsx:63-66`) | `MessageExecutionFailed` for the message |
| U-072 | Recorded: unknown | "Delivered, no invoice event" (`Outcome.tsx:67-70`) | delivery tx without our events |
| U-073 | Resume from `?tx=` or localStorage | `useJourney.ts:21-25` dispatches `RESUME` → stage `submitted` after first paint (pay panel flashes first, UF-35) | valid 64-hex `?tx=`, else `localStorage["ulak:pay:{idText}"]` |
| U-074 | Resume with a hash that never mines / does not exist on Fuji | stuck at U-058 → U-059 forever; pay panel hidden; hash re-stored in localStorage | `getTransactionReceipt` throws forever (`useJourney.ts:49-51`) (UF-2) |
| U-075 | Resume with another invoice's payment hash | Outcome for the other invoice's `PaymentApplied`, worded as this invoice ("Invoice #N is paid…") | no `invoiceId` check (`lib/bridge/teleporter.ts:48-70`, `Outcome.tsx:40-46`) (UF-1) |
| U-076 | Paid, not tracking | stamp "Paid" + panel "This invoice is paid. Nothing more is due. Keep this link as your receipt." (`PayInvoice.tsx:220-226`) | `status === 3`, journey idle/rejected/failed |
| U-077 | Cancelled | stamp "Cancelled" + "This invoice was cancelled by the seller. It cannot be paid." (`:227-229`) | `status === 4` (any non-3 closed status) |
| U-078 | Stamp change while on screen | `Stamp.tsx:12-16` 350 ms press animation | status name changes (e.g. after U-065 refetch) |
| U-079 | Reserve strip loading / not deployed | `components/proof/ReserveStrip.tsx:6` "—" with no reason | `status` loading or missing |
| U-080 | Reserve strip error | "Could not read" | query error |
| U-081 | Reserve strip ok / short | values + " USDC"; "Collateral pending: X USDC not locked yet" (`:28`) | as U-023/U-024 |
| U-082 | Retry after failure | "Try again" → `reset()` (`PayInvoice.tsx:320-322`, `useJourney.ts:88-94` clears storage and `?tx=`) → pay panel; focus not managed | click |
| U-083 | "Pay a different amount" | `reset()` + prefill remaining (`PayInvoice.tsx:311-314`) → pay panel; focus lost | click |

### 2.3 `/seller`

| ID | State | Renders (file:line) | Trigger |
|---|---|---|---|
| U-084 | Not deployed | `components/NotDeployed.tsx:8-21` h1 "Invoices" + "Not deployed yet: invoiceBook, kycGate has no address in this build." | missing `invoiceBook` / `kycGate` |
| U-085 | L1 RPC not configured | `NotDeployed.tsx:10-11` "The Ulak L1 RPC is not configured (NEXT_PUBLIC_L1_RPC_URL)." | no `NEXT_PUBLIC_L1_RPC_URL` |
| U-086 | No wallet | `components/SellerDashboard.tsx:56-64` "Connect your wallet (top right) to issue invoices and see your ledger." | not connected (also during wagmi `reconnecting`) |
| U-087 | Access loading | titlebar without badge; "Loading your balance…" (`:130-131`); create form enabled (`blocked` false while pending, `:122`) | `access.isPending` |
| U-088 | Access read error | `ErrorBox` "Could not read your status on Ulak L1." (`:109`); balance panel shows only its heading (`:143`) | `access.isError` |
| U-089 | Not allowlisted (role 0) | badge "Not allowlisted" (`:102`); note `role=alert` "This wallet cannot create invoices." + "Send anyway" (`:328-339`); "Create invoice" disabled with reason (`:372-381`) | `role === 0` |
| U-090 | Allowlisted, KYC revoked | badge "Allowlisted · not KYC-verified"; warn note (`:110-118`) | `role !== 0 && !kyc` |
| U-091 | Allowlisted + KYC | badge "Allowlisted · KYC verified" | |
| U-092 | No L1 gas | "Gas on Ulak L1: 0.00 USDC. You need a little to send transactions." (`:139-140`) | `gas === 0n` (balances under 1e12 wei also print 0.00 without the hint) |
| U-093 | Nothing to withdraw | "Withdraw" disabled, reason "Nothing to withdraw yet. Paid invoices add to this balance." (`:425-435`) | `credit === 0n` |
| U-094 | Credit available | "Withdraw X USDC" | `credit > 0n` |
| U-095 | Create: amount invalid / empty after submit | `AmountInput` error (`:350-357`): "Enter an amount, e.g. 12 or 12.50." or `parseUsdc` text; focus to amount (`:318`) | `tried || amount` and parse fails (error shows while typing, UF-30) |
| U-096 | Create: reference too long | "The reference is longer than 31 bytes." (`lib/ref.ts:9`; shown `:364-366`) | > 31 UTF-8 bytes after trim |
| U-097 | Write: wallet confirm | button loading "Confirm in your wallet…" (`:378`); `WriteStatus` "Confirm in your wallet…" (`components/WriteStatus.tsx:25-30`) | `state.kind === "working"` (`hooks/useL1Write.ts:34`) |
| U-098 | Write: wrong network | `walletOn(connector, 362699)` switches or adds Ulak L1 (`useL1Write.ts:37`); rejection → U-101 "You rejected the request in the wallet." | wallet not on 362699 |
| U-099 | Write: L1 RPC not configured in wallet add | "The Ulak L1 RPC URL is not configured (NEXT_PUBLIC_L1_RPC_URL), so it cannot be added to the wallet." (`chain-switch.ts:49-52`) via error state | unknown chain + no RPC URL |
| U-100 | Write: simulation failed | `WriteStatus.tsx:31-41` warn note with `readableError` + "The transaction would fail, so it was not sent." + "Send anyway" | `simulateContract` throws (`useL1Write.ts:40-44`), e.g. `NotVerified`, `NotOpen`, `NothingToWithdraw`, `BelowMinimumInvoice` |
| U-101 | Write: error (generic) | `WriteStatus.tsx:49-54` `role=alert` message + raw `<pre>` | wallet / RPC error, incl. user rejection |
| U-102 | Write: refused by txAllowList | `WriteStatus.tsx:43-48` "Rejected by Ulak L1 before reaching a block" + raw + "There is no explorer link…" | raw matches `/allow ?list/i` |
| U-103 | Write: pending | "Sent 0x…, waiting for Ulak L1…" (`WriteStatus.tsx:55-59`), create button "Creating on Ulak L1…" | tx hash returned |
| U-104 | Write: reverted | "Reverted on Ulak L1: 0x…" `role=alert` (`WriteStatus.tsx:67-72`) | receipt status reverted (e.g. after "Send anyway") |
| U-105 | Create success | printed receipt (`:386-415`, `aria-live=polite`): Invoice #N, Amount, Reference, Transaction (L1 link), pay URL + "Copy pay link"; form cleared; generic success line hidden (`:382`); new row highlighted (`:211`) | `InvoiceCreated` decoded from receipt (`:287-303`) |
| U-106 | Withdraw success | "Paid out on Ulak L1. 0x…" (`:436`) | |
| U-107 | Cancel success | "Invoice cancelled. 0x…" (`:239`) | |
| U-108 | Ledger loading | "Loading your invoices from Ulak L1…" (`:156-157`) | `ledger.isPending` |
| U-109 | Ledger error | `ErrorBox` "Could not read invoices from Ulak L1." + "Retry" (`:158-163`) | `ledger.isError` |
| U-110 | Ledger empty | "No invoices yet. Create one and send the pay link to your buyer." (`:164-165`) | no `InvoiceCreated` for seller |
| U-111 | Ledger rows, statuses loading | "…" in Paid and Status (`:216,221`) | `invoices` query pending |
| U-112 | Ledger rows, status read failed | "…" forever, no Cancel button, no error (UF-24) | `invoices.isError` not handled |
| U-113 | Row Open | badge "Open" + "Copy pay link", "Open", "Cancel" (`:221-231`) | `status === 1` |
| U-114 | Row Partial / Paid / Cancelled | badge "Partially paid" / "Paid" / "Cancelled", no Cancel | `status` 2/3/4 (contract `cancelInvoice` requires Open, `InvoiceBook.sol:264`) |
| U-115 | Cancel dialog | `components/seller/ConfirmDialog.tsx:33-46` modal, focus on "Keep invoice", Esc closes | click "Cancel" |
| U-116 | Download CSV available | button `:150-154` | `ledger.data.length > 0` |
| U-117 | Copy pay link copied | "Copied" for 1.5 s (`:257-276`); clipboard error → silent | click |

### 2.4 `/ops`

| ID | State | Renders (file:line) | Trigger |
|---|---|---|---|
| U-118 | Not deployed / RPC missing | `NotDeployed.tsx` h1 "Refund queue" + reason | as U-084/U-085 |
| U-119 | No wallet | `components/OpsDashboard.tsx:29-37` "This page is for Ulak operators. Connect an operator wallet (top right)." | no address |
| U-120 | Role loading | "Loading your operator role…" (`:38-44`) | `isOperator` query pending |
| U-121 | Role read error | `ErrorBox` "Could not read the operator role on Ulak L1." (`:45-51`) | query error |
| U-122 | Non-operator | "…The connected address is not an InvoiceBook operator." (`:52-60`) | `isOperator === false` |
| U-123 | Operator: proof | "Proof of backing" + `LiveProofGrid` (states as U-020…U-025) (`:64-67`) | operator |
| U-124 | Refunds loading / error / empty | "Loading refunds…" / "Could not read refunds on Ulak L1." / "No refunds." (`:83-88`) | `getRefunds` (`lib/data.ts:37-48`) |
| U-125 | Refund rows | table `:90-120`; state "Queued: returns when the C-Chain exit opens." or "Sent from Ulak · awaiting relay to C-Chain" (`:115`); heading count "(N pending)" (`:81`) over newest 100 only (UF-23) | `refundCount > 0` |
| U-126 | Access lookup: invalid | "Not an address." (`:143`) | text not `isAddress` |
| U-127 | Access lookup: loading / error / result | "Loading access…" / "Could not read." / facts: Address (+copy), KYC "Verified"/"Not verified", txAllowList role name (`:144-160`, roles `lib/data.ts:16`) | valid address |

### 2.5 `/l1/tx`

| ID | State | Renders (file:line) | Trigger |
|---|---|---|---|
| U-128 | Default | `app/l1/tx/page.tsx:10-24` badge + "chain 362699", h1, intro with link `/pay/1` "paid invoice", `L1TxLookup` | always |
| U-129 | Lookup invalid | "Enter a transaction hash: 0x followed by 64 hex characters." (`components/L1TxLookup.tsx:23-27`) | `parseTxHash` null |
| U-130 | Lookup valid | `router.push('/l1/tx/{lowercase hash}')` (`L1TxLookup.tsx:6-9,29`); accepts any link that ends in a hash | |

### 2.6 `/l1/tx/[hash]`

| ID | State | Renders (file:line) | Trigger |
|---|---|---|---|
| U-131 | Route suspense | `app/l1/tx/[hash]/page.tsx:10` "Loading…" | |
| U-132 | Invalid hash | `components/L1Tx.tsx:70-76` head (raw input echoed in `<code>`, no copy button) + `ErrorBox` "This is not a transaction hash (0x followed by 64 hex characters)." HTTP 200 | `!/^0x[0-9a-fA-F]{64}$/` |
| U-133 | L1 RPC not configured | `L1Tx.tsx:77-83` `Disabled` | `!l1Client` |
| U-134 | Loading receipt | "Loading the receipt…" (`:90-91`) | query pending |
| U-135 | Not found / pending / RPC failure on receipt | "No receipt for this hash on Ulak L1 (chain 362699). It may be pending, on another chain, or never sent." (`:98-99`) | `getTransactionReceipt(...).catch(() => null)` (`:50`) — **any** error, incl. 429 / busy, lands here (UF-5). No auto-refresh for pending |
| U-136 | Block read error | `ErrorBox` "Could not read the transaction from Ulak L1." + "Retry" (`:92-97`) | only `getBlock` failing (`:52`) |
| U-137 | Success / reverted receipt | facts: Status "Success"/"Reverted", Block "#N", Time (UTC) `YYYY-MM-DD HH:MM:SS`, From, To or "Contract creation 0x…", Gas used; "Events (N)" list with decoded name + args, or "Unknown event" + topic0, or "No events." (`:101-145`); "Check it yourself" curl + "Copy command" + Builder Hub link (`:149-161`) | receipt found |

### 2.7 `/preview` (dev only)

| ID | State | Renders | Trigger |
|---|---|---|---|
| U-138 | Production | Next 404 (`app/preview/page.tsx:7`) | `NODE_ENV === "production"` |
| U-139 | Development gallery | `app/preview/PreviewStates.tsx:57-114` (stamps, 9 journeys, 4 proof states, 4 write states, buttons/badges) | dev |

### 2.8 Not found / error

| ID | State | Renders | Trigger |
|---|---|---|---|
| U-140 | Unknown route (`/foo`, `/pay`, `/pay/1/x`) | Next default not-found inside root layout | no `app/not-found.tsx` |
| U-141 | Uncaught render error / bad env at startup | Next default error ("Application error…") | no `error.tsx` / `global-error.tsx`; `config/env.ts:7,14,29` throw at module load on bad `NEXT_PUBLIC_*` |

### 2.9 API routes (states the UI can surface)

`/api/pay` (`app/api/pay/route.ts`, `server/pay.ts`). The `error` string is shown verbatim in the pay page's FailedOutcome (U-057).

| ID | Status / code | Message (file:line) | Trigger |
|---|---|---|---|
| U-142 | 429 `rate_limited` | "Too many requests. Wait a minute and try again." (`route.ts:12-13`) | > 10 req/min/IP (per instance) |
| U-143 | 503 `not_configured` | `platform.ts:22-24` reasons | no/invalid `PLATFORM_PRIVATE_KEY`, missing addresses, no L1 URL |
| U-144 | 400 `invalid_request` | "The body must be JSON." (`route.ts:22`) / "{path}: {zod message}" (`pay.ts:68-71`) | bad JSON / schema (strict object) |
| U-145 | 400 `below_minimum` / `above_maximum` | `pay.ts:75-76` | value < 0.01 or > 10,000 USDC |
| U-146 | 400 `nonce_mismatch` | `pay.ts:79` | nonce ≠ server recompute |
| U-147 | 400 `expired` / `not_yet_valid` | `pay.ts:82-83` | validBefore ≤ now+30 s / validAfter ≥ now |
| U-148 | 409 `invoice_not_payable` / `overpayment` / `buyer_not_verified` / `seller_not_verified` | `pay.ts:90-95` | L1 pre-checks |
| U-149 | 503 `l1_unavailable` / `fuji_unavailable` | `pay.ts:97,104` | RPC failures |
| U-150 | 409 `authorization_used` | `pay.ts:102` | nonce already used |
| U-151 | 422 `would_revert` / `simulation_failed` | `pay.ts:117` (readableError) | simulation fails |
| U-152 | 502 `send_failed` | `pay.ts:123` | broadcast throws |
| U-153 | 500 `internal` | "Unexpected server error." (`route.ts:30`) | handler throws |
| U-154 | 200 | `{ txHash }` | success |

`/api/l1` (`app/api/l1/route.ts`, `server/l1-read.ts`). JSON-RPC errors reach the UI only inside `ErrorBox` "Details".

| ID | Status / code | Message | Trigger |
|---|---|---|---|
| U-155 | 503 | "The Ulak L1 RPC is not configured." (`route.ts:16`) | no upstream |
| U-156 | 429 / −32005 | "Too many requests. Wait a minute and try again." (`route.ts:18`) | > 600/min/IP |
| U-157 | 413 / −32600 | "Request too large." (`:21`) | > 256 KiB |
| U-158 | 400 / −32700 | "Parse error." (`:26`) | bad JSON |
| U-159 | 400 / −32600 | "A batch holds 1 to 50 requests." (`:29`) | empty / > 50 batch |
| U-160 | 200 + item −32600 / −32601 | "Invalid JSON-RPC request." / "{method} is not available here: this endpoint only reads." (`l1-read.ts:222,224`) | per item |
| U-161 | 200 + item −32005 (busy) | "The Ulak L1 RPC is busy. Try again in a few seconds." (`l1-read.ts:173`) | node 429/5xx after 4 retries and no stale copy |
| U-162 | 200 stale answer | served silently up to 10 min old (`l1-read.ts:37-38,181-193`) | node refusing; UI cannot tell (UF-10) |

## 3. Interactive elements

Columns: accessible name source · action · disabled (reason shown?) · loading / double-click protection.

### Global

| ID | Element (file:line) | Name source | Does | Disabled / reason | Loading / double-click |
|---|---|---|---|---|---|
| E-001 | Logo link `SiteHeader.tsx:18-20` | text "Ulak" | → `/` | — | — |
| E-002 | Nav "Seller" `:22-24` | text; `aria-current=page` on `/seller*` | → `/seller` | — | — |
| E-003 | Nav "Pay an invoice" `:25-35` | text; `aria-current=page` on `/pay*` | `/#pay`; on `/` prevents default and fires `ulak:open-pay` | — | — |
| E-004 | Nav "How it works" `:36` | text | `/#how` | — | — |
| E-005 | Nav "Refund queue" `:37-41` | text | `/ops` (operators only) | hidden for others | — |
| E-006 | Connect button(s) `ConnectButton.tsx:29-32` | text "Connect wallet" / "Connect {name}" / "Connecting…" | wagmi connect | disabled while pending, no reason needed (spinner + text) | `aria-busy`; disabled while pending |
| E-007 | "Disconnect" `ConnectButton.tsx:20-22` | text | disconnect, no confirm; focus lost (button unmounts) | — | — |
| E-008 | Footer "Source on GitHub" `SiteFooter.tsx:7` | text | external, same tab, no `rel` | — | — |
| E-009 | Footer "C-Chain explorer" `SiteFooter.tsx:8` | text | Snowtrace testnet, same tab | — | — |

### `/`

| ID | Element | Name source | Does | Disabled | Loading |
|---|---|---|---|---|---|
| E-010 | "Create an invoice" link `PayLookup.tsx:52-54` | text | → `/seller` | — | — |
| E-011 | "Pay an invoice" anchor `PayLookup.tsx:55-67` | text; `aria-controls="pay"`, `aria-expanded` | opens form + focuses input (acts as a disclosure **button** but is an `<a href="#pay">`) | — | — |
| E-012 | Invoice input `#inv-input` `:94-106` | `<label for>` "Got an invoice? Paste its link or number"; placeholder; `aria-describedby="inv-error"`; `aria-invalid` on error | typing clears the error | — | — |
| E-013 | "Open invoice" submit `:107-109` | text | validate → `router.push` | never disabled | none needed (navigation) |
| E-014 | Error line `#inv-error` `:111-113` | `aria-live=polite` | — | — | — |
| E-015 | "UlakGateway on Snowtrace ↗" `ProofGrid.tsx:13-17` | text (no new-tab hint) | external, `target=_blank rel=noreferrer` | — | — |

### `/pay/[id]`

| ID | Element | Name source | Does | Disabled | Loading |
|---|---|---|---|---|---|
| E-016 | "Try another invoice" `PayInvoice.tsx:56-58` | text | → `/#pay` | — | — |
| E-017 | Seller address copy `ExplorerLink.tsx:30` via `:193` | `aria-label` "Copy address" (visible "Copy") | clipboard; "Copied" 1.5 s; failure silent | — | — |
| E-018 | Connect / Disconnect in pay panel `:238` | as E-006/E-007 | | | |
| E-019 | Amount `#amount` `AmountInput.tsx:28-38` | `<label>` "Amount to pay"; `aria-describedby="amount-error amount-hint"`; `inputMode=decimal` | edits amount | `disabled={busy}` — unreachable (panel unmounts when busy) | — |
| E-020 | UlakGateway address link in summary `SigningSummary.tsx:12` | short address text 8…6 | Snowtrace, new tab, no new-tab hint | — | — |
| E-021 | "Sign & pay X USDC" `PayInvoice.tsx:273-283` | text | `signAndPay()` | disabled by `blocker` (`:119-131`), reason shown below (`Button.tsx:40-44`), linked by `aria-describedby` (the button is not focusable while disabled) | loading state never shown (UF-3); double click: the panel unmounts on first click; `signAndPay` itself has no guard — **verify** |
| E-022 | Journey C-Chain tx link `ExplorerLink.tsx:16-18` | short hash 8…6 + sr-only " (opens the C-Chain explorer)" | Snowtrace, new tab | — | — |
| E-023 | Journey L1 tx link `ExplorerLink.tsx:11-13` | short hash + "↗" + sr-only " (Ulak L1 transaction)" | in-app `/l1/tx/…` (same tab, despite the ↗) | — | — |
| E-024 | "Pay the remaining X USDC" `Outcome.tsx:79-81` | text | reset + sign `remaining` at once | — | no loading; Outcome unmounts on click |
| E-025 | "Pay a different amount" `Outcome.tsx:82-84` | text (`.btn-link`, `min-height: 0`) | reset + prefill | — | focus lost |
| E-026 | "Try again" `Outcome.tsx:99-101` | text | reset to pay panel | — | focus lost |
| E-027 | Reserve strip "How this is checked" `ReserveStrip.tsx:29` | text | `/#proof` | — | — |

### `/seller`

| ID | Element | Name source | Does | Disabled | Loading |
|---|---|---|---|---|---|
| E-028 | "Send anyway" (blocked note) `SellerDashboard.tsx:334-336` | text | `createInvoice` without simulation, gas 500k | never | loading "Sending…" while working/pending |
| E-029 | Amount `#f-amount` `:350-357` | label "Amount"; placeholder "12.00" | | — | — |
| E-030 | Reference `#f-ref` `:360-363` | label "Your invoice number"; help text `:367-369` **not** in `aria-describedby` | | — | — |
| E-031 | "Create invoice" submit `:372-381` | text | simulate + send | disabled when role 0, reason shown | loading "Confirm in your wallet…" / "Creating on Ulak L1…" |
| E-032 | Printed receipt L1 tx link `:404` | as E-023 | | | |
| E-033 | Printed receipt "Copy pay link" `:410` | text (no `aria-label`; names identical to row buttons) | clipboard | — | "Copied" 1.5 s |
| E-034 | "Withdraw X USDC" `:425-435` | text | `withdraw()` | disabled when credit 0, reason shown | "Withdrawing…" |
| E-035 | "Download CSV" `:151-153` | text | `ulak-{address}.csv` via blob URL revoked synchronously | — | none |
| E-036 | "Retry" (ledger error) `:160-162` | text | `ledger.refetch()` | — | none (no `loading`) |
| E-037 | Row "Copy pay link" `:257-276` | text "Copy pay link" (same for every row) | clipboard | — | — |
| E-038 | Row "Open" link `:223` | text "Open" (same for every row) | `/pay/{id}` | — | — |
| E-039 | Row "Cancel" `:227-229` | text "Cancel" (same for every row; `.btn-ghost.danger`) | opens dialog | not disabled while a cancel is pending | none (UF-22) |
| E-040 | Dialog `ConfirmDialog.tsx:34-45` | `aria-labelledby="dlg-title"` (h3 "Cancel invoice"); modal `showModal()` | Esc / `close` → keep | — | — |
| E-041 | Dialog "Keep invoice" `:38-40` | text; initial focus | close | — | — |
| E-042 | Dialog "Cancel invoice" `:41-43` | text | close + `cancelInvoice(id)` | — | dialog closes immediately |
| E-043 | `WriteStatus` "Send anyway" `WriteStatus.tsx:36-38` | text | re-run without simulation | — | none, but the block unmounts on click |
| E-044 | `WriteStatus` tx links `:58,64,70` | as E-023 | | | |
| E-045 | ErrorBox `<details><summary>Details` `State.tsx:16-21` (appears in every ErrorBox: /pay U-038, /ops U-121 U-124, /l1/tx/[hash] U-136, /seller) | summary text | expands raw error | — | — |

### `/ops`

| ID | Element | Name source | Does | Disabled | Loading |
|---|---|---|---|---|---|
| E-046 | Buyer address copy per row `OpsDashboard.tsx:110` | `aria-label` "Copy address" (same each row) | clipboard | — | — |
| E-047 | Address input `#access-addr` `:139-142` | label "Address"; placeholder "0x…"; `aria-invalid`; error `:143` not linked, not live | live lookup as you type | — | — |
| E-048 | Result address copy `:153` | "Copy address" | | | |
| E-049 | Proof link (E-015) | | | | |

### `/l1/tx` and `/l1/tx/[hash]`

| ID | Element | Name source | Does | Disabled | Loading |
|---|---|---|---|---|---|
| E-050 | Intro link "paid invoice" `app/l1/tx/page.tsx:19` | text | `/pay/1` | — | — |
| E-051 | Tx hash input `#tx-input` `L1TxLookup.tsx:34-47` | label "Transaction hash on Ulak L1"; placeholder "0x…"; `aria-describedby="tx-error"` | | — | — |
| E-052 | "Open transaction" `:48-50` | text | `router.push` | — | — |
| E-053 | Error `#tx-error` `:52-54` | `aria-live=polite` | | | |
| E-054 | "Copy hash" `L1Tx.tsx:65` | `aria-label` "Copy hash transaction hash" (stutter, UF-21) | clipboard | hidden for invalid hash | "Copied" |
| E-055 | "Retry" `L1Tx.tsx:94-96` | text | `q.refetch()` | — | none |
| E-056 | "Copy command" `L1Tx.tsx:153` | `aria-label` "Copy command RPC command" (stutter) | copies curl | — | "Copied" |
| E-057 | "Builder Hub explorer" `L1Tx.tsx:156-158` | text | external, new tab, no hint | — | — |

### `/preview` (dev): buttons are inert (`noop`), listed in COPY.md only.

## 4. Candidate findings

| ID | Sev | Finding | Evidence |
|---|---|---|---|
| UF-1 | P1 | **A crafted `?tx=` makes `/pay/N` print a false receipt for another invoice.** `useJourney` resumes any well-formed hash from the URL; the adapter finds the L1 outcome by message id only; `Outcome` never checks `applied.invoiceId` against the page id. `/pay/5?tx=<invoice 1's paying tx>` shows "Paid in full · Invoice #5 is paid. Keep this link as your receipt." on the real domain (the stamp still shows the true status). In the partial case, "Pay the remaining X" uses the other invoice's `paidUsdc6` (`PayInvoice.tsx:182-183`). The hash is also written to localStorage, so it persists. | `hooks/useJourney.ts:21-25,27-35`; `lib/bridge/teleporter.ts:48-70`; `lib/bridge/decode.ts:57`; `components/receipt/Outcome.tsx:38-49`; `components/PayInvoice.tsx:179-183,300-316` |
| UF-2 | P1 | **The pay page can get stuck with no way to pay.** Once a journey is resumed (`?tx=` or localStorage), `tracking` hides the pay panel. Only `failed` (Try again) and applied-partial (two buttons) offer a way back. A hash that never mines (dropped platform tx, typo, a C-Chain tx that is not ours but never existed) polls forever and ends in `timeout` with no button; `refunded`, `executionFailed`, `unknown` and `treasury` outcomes have no button either. The hash is persisted per invoice in localStorage, so reloading or removing `?tx=` does not help. | `PayInvoice.tsx:118,186,220,234,317`; `useJourney.ts:23,29,43-52`; `Journey.tsx:42`; `Outcome.tsx:77` |
| UF-3 | P2 | **The sign button's loading state is unreachable and focus is lost on click.** `tracking` is true from `signing`, so the panel (button, amount field) unmounts as soon as the user clicks; "Waiting for your signature…" and `disabled={busy}` never render; the focused button disappears, so focus falls to `<body>` while the wallet is open. `signAndPay` has no re-entrancy guard of its own (protection relies on the unmount). | `PayInvoice.tsx:117-118,234,259,276-281,133-137` |
| UF-4 | P2 | **Rejecting the network switch or chain add is reported as cancelling the signature.** `walletOn` runs inside the same `try`; a 4001 from `wallet_switchEthereumChain` / `wallet_addEthereumChain` → `SIGN_REJECTED` → "You cancelled the signature in your wallet." | `PayInvoice.tsx:139-140,163-164,284-288`; `lib/errors.ts:42-45`; `lib/chain-switch.ts:45,53` |
| UF-5 | P2 | **`/l1/tx/[hash]` turns any RPC failure into "No receipt… never sent".** `getTransactionReceipt(...).catch(() => null)` swallows 429, busy (−32005), timeouts; the Retry branch is reachable only when `getBlock` fails. A judge checking a real hash during a 429 burst is told the tx may never have been sent. Pending txs also get no auto-refresh. | `components/L1Tx.tsx:48-54,92-99` |
| UF-6 | P2 | **No distinct "RPC busy / 429" state anywhere; `/pay` error has no Retry.** Every read error collapses to a generic sentence with the −32005 text only inside "Details". On `/pay`, the error early return also fires on a failed background refetch (15 s interval) and hides the whole page, including an in-flight receipt — **verify** TanStack v5 behavior. | `PayInvoice.tsx:76,108-114`; `State.tsx:11-26`; `server/l1-read.ts:173`; `ProofGrid.tsx:25` |
| UF-7 | P2 | **False claim: "Only KYC-verified wallets can send transactions on Ulak L1."** The gate for sending L1 txs is the txAllowList, separate from KycGate. The seller page itself shows "Allowlisted · not KYC-verified" and says such a wallet "can send transactions"; the relayer and operator also transact. Same idea in the hero lead: "your Ulak L1, where only verified businesses can transact". | `app/page.tsx:15-16,70` vs `components/SellerDashboard.tsx:99-117`, `lib/data.ts:30-33` |
| UF-8 | P2 | **"network fees paid by Ulak" is false for sellers.** The line sits under both CTAs including "Create an invoice"; sellers pay L1 gas for createInvoice / cancelInvoice / withdraw from their own wallet (`useL1Write` sends from the wallet; the page even shows "Gas on Ulak L1" and "You need a little to send transactions"). True for buyers only. | `components/PayLookup.tsx:69-71`; `hooks/useL1Write.ts:46`; `SellerDashboard.tsx:138-141` |
| UF-9 | P3 | **"Each stop leaves / links to a transaction" is not true.** The Signed step is an off-chain signature with no tx; the relay step shows "Delivered" with no link; the L1 link opens the app's own page, not "an explorer". | `app/page.tsx:65`; `PayInvoice.tsx:295-297`; `Journey.tsx:31-60` |
| UF-10 | P3 | **"Straight from the public Ulak L1 RPC" / "Read live" overstate freshness.** Browser L1 reads go through `/api/l1` with a 10 s cache, 10 min for final answers, and up to 10 min stale while the node refuses; the block number shown next to a value comes from a separately cached `eth_blockNumber`. The curl in "Check it yourself" does hit the node directly. | `app/l1/tx/page.tsx:18`; `L1Tx.tsx:89,151`; `ProofGrid.tsx:12`; `lib/clients.ts:17-22`; `server/l1-read.ts:27-38,109,181-193` |
| UF-11 | P2 | **Two meanings of "invoice number".** The seller fills "Your invoice number" (the free-text `ref`, shown elsewhere as "Reference"); the buyer is asked to "Paste its link or number" / "invoice number, e.g. 12" meaning the on-chain id. A buyer who types the seller's own invoice number (e.g. `INV-2024-7`) gets "Enter an invoice number like 12…". | `SellerDashboard.tsx:361,368`; `PayLookup.tsx:83,91,98`; `PayInvoice.tsx:209` |
| UF-12 | P2 | **"Your signature was not used; you can retry." is not guaranteed.** `send_failed` covers any throw from `writeContract`, including a timeout after the raw tx reached the node. Retrying signs a new authorization (new salt); if the first tx lands, the second can overpay into the refund queue, which cannot be returned today. **Verify** with a fault-injected send. | `server/pay.ts:120-124`; `server/send.ts:11-12` |
| UF-13 | P3 | **Metadata gaps.** Only the root layout sets title + description; `/pay/[id]`, `/seller`, `/ops`, `/preview` reuse the landing title; no `title.template` (brand first on `/`, last on `/l1/tx*`); no per-invoice title; no Open Graph / Twitter card (pay links shared in chat show no preview), no `metadataBase`, no `viewport.themeColor`, no `robots` (e.g. `noindex` for `/ops`, `/pay/*`), no manifest / apple-icon. | `app/layout.tsx:14-17`; `app/l1/tx/page.tsx:7`; `app/l1/tx/[hash]/page.tsx:5`; no `robots.ts`/`opengraph-image`/`manifest` in `app/` |
| UF-14 | P3 | **No custom 404 / error pages; soft 404s.** No `app/not-found.tsx`, `error.tsx`, `global-error.tsx`. Bad and unknown invoice ids, and bad tx hashes, render "not found" copy with HTTP 200 instead of calling `notFound()`. A bad `NEXT_PUBLIC_*` value throws at module load (`config/env.ts:7,14,29`) and shows the default error. | `PayInvoice.tsx:39,115`; `L1Tx.tsx:70-76` |
| UF-15 | P3 | **No print stylesheet**, though the copy says "Keep this link as your receipt". Printing `/pay/N` prints header, nav, footer, reserve strip, and a receipt drawn with `mask` + `drop-shadow` and background colors (dropped by default in print). No "Print / Save as PDF" action. | `styles/postmark.css` (no `@media print`); `PayInvoice.tsx:224`; `Outcome.tsx:46` |
| UF-16 | P3 | **Favicon is probably the scaffold default** (added in scaffold commit `de2d0a9`, 3-size ICO) — verify visually; no `icon.svg` / `apple-icon`. | `app/favicon.ico` |
| UF-17 | P3 | **Non-canonical ids accepted.** `/pay/007` shows "Invoice #007", separate query cache and separate localStorage journey (`ulak:pay:007` vs `ulak:pay:7`); no redirect to `/pay/7`. | `PayInvoice.tsx:39,48,199`; `useJourney.ts:14` |
| UF-18 | P3 | **Dead or wrong fallback code.** `PayInvoice.tsx:40` `!l1Client` arm is unreachable (bridge check fails first) and would name KycGate; blocker "The invoice is {status}." (`:119-120`) is unreachable (panel only when payable); amount `disabled={busy}` unreachable (UF-3); `PROOF_NOT_CONNECTED` and the stale header comment ("The gateway is not deployed yet…") in `components/proof/proof.ts:3-5,17-22`; `useProofValues.ts:22` says "Refreshes every 30 s" but uses 60 s (`:37,48`); `lib/journey.ts:89-115` `describe()` and `:67` rejection text are never rendered; `app/api/pay/route.ts:1` and `server/send.ts:1` still say PayRouter. | as listed |
| UF-19 | P3 | **Revert map misses the live contracts' errors.** No entries for UlakGateway (`InvalidGasLimit`, `ExitClosed`, `ExceedsLocked`, `WrongSourceChain`, …), UlakMinter, or InvoiceBook `RefundBridgeUnavailable`, `NotWholeUsdcUnit`, `NotMinter`; they print "The transaction would revert: ExitClosed". `NotOperator` text "Only an operator can send refunds." refers to a button that no longer exists. | `lib/errors.ts:5-32`; `contracts/src/UlakGateway.sol:91-101`; `contracts/src/InvoiceBook.sol:150-169` |
| UF-20 | P3 | **Developer text reaches buyers.** API schema errors such as "invoiceId: must be a decimal integer string" or zod defaults show in FailedOutcome; refund reasons print enum names ("reason: BuyerNotVerified", ops "Reason" column); WriteStatus prints raw RPC text; the KYC-revoked note names `createInvoice` and `NotVerified`. | `server/pay.ts:68-71`; `Outcome.tsx:58`; `OpsDashboard.tsx:114`; `WriteStatus.tsx:46,52`; `SellerDashboard.tsx:114` |
| UF-21 | P3 | **a11y visible in JSX/CSS.** (a) `aria-label="no value"` on a generic `<span>` is not exposed reliably (`ProofGrid.tsx:21`). (b) Copy button names stutter: "Copy hash transaction hash", "Copy command RPC command" (`CopyButton.tsx:11` + `L1Tx.tsx:65,153`). (c) Per-row "Open", "Copy pay link", "Cancel", "Copy address" have identical names (`SellerDashboard.tsx:223-229,273`; `OpsDashboard.tsx:110`). (d) Nested live regions: the receipt `<section aria-live=polite>` contains `Outcome role=status/alert` and the stamp has `role=status` (`PayInvoice.tsx:293`; `Outcome.tsx:74,96`; `Stamp.tsx:16`) → double announcements. (e) Journey step state (todo/active/done/warn) is only in `data-state` + CSS `::before` glyphs "○ ◐ ✓ !" (`Journey.tsx:66`; `postmark.css:133-136`). (f) "Pay an invoice" is an `<a href="#pay">` with `aria-expanded` acting as a button (`PayLookup.tsx:55-67`). (g) AccessLookup error not linked or live (`OpsDashboard.tsx:141-143`); reference help text not in `aria-describedby` (`SellerDashboard.tsx:362,367`). (h) New-tab links without a hint (`ProofGrid.tsx:14`; `ExplorerLink.tsx:34`; `L1Tx.tsx:156`; `SigningSummary.tsx:12`); internal L1 links carry "↗" (`ExplorerLink.tsx:12`). (i) No skip link (`app/layout.tsx:22-31`). (j) `.btn-link` "Pay a different amount" has `min-height: 0` (`postmark.css:40`) — check the 24 px target. (k) Focus is not managed after Disconnect, "Try again", "Pay a different amount" (elements unmount). (l) Clipboard failure is silent (`CopyButton.tsx:17-19`; `SellerDashboard.tsx:268-270`). | as listed |
| UF-22 | P3 | **Cancel has no pending lock and a shared status line.** Row "Cancel" buttons stay enabled during a pending cancel; one `WriteStatus` under the table reports any row without naming the invoice. | `SellerDashboard.tsx:183-184,227-229,239` |
| UF-23 | P3 | **"(N pending)" counts only the newest 100 refunds.** | `lib/data.ts:38-41`; `OpsDashboard.tsx:78-81` |
| UF-24 | P3 | **Seller table hides a status read error.** `invoices` query errors leave "…" in Paid/Status forever and drop the Cancel button, with no message. | `SellerDashboard.tsx:92-96,206-231` |
| UF-25 | P3 | **CSV download revokes the blob URL synchronously** after `a.click()`; **verify** in Firefox and Safari. Filename carries the full address. | `SellerDashboard.tsx:151,441-448` |
| UF-26 | P3 | **"(top right)" is wrong on narrow screens**: under 520 px the nav takes a full row and the connect button wraps below it. | `SellerDashboard.tsx:61`; `OpsDashboard.tsx:34`; `postmark.css:203,214` |
| UF-27 | P3 | **"Valid for 60 minutes after you sign"** is counted from when the authorization is built, before the wallet prompt. | `SigningSummary.tsx:16-17`; `PayInvoice.tsx:149`; `lib/pay.ts:167` |
| UF-28 | P3 | **The `/l1/tx` example "the last step of a paid invoice" (`/pay/1`) does not lead to an L1 tx** in a fresh browser: `/pay/1` shows the closed panel; the journey with its L1 link appears only with `?tx=` or localStorage. | `app/l1/tx/page.tsx:18-19`; `PayInvoice.tsx:220-226` |
| UF-29 | P3 | **Onboarding dead ends.** "Ask the operator to approve it." / "Ask the seller to have this wallet verified" with no contact or form anywhere; landing never says buyers must be KYC-verified. | `SellerDashboard.tsx:332`; `PayInvoice.tsx:245`; `SiteFooter.tsx:9`; `app/page.tsx:15` |
| UF-30 | P3 | **Premature validation.** The create-invoice amount shows "The minimum is 0.01 USDC." as soon as "0" is typed on the way to "0.5". | `SellerDashboard.tsx:356` |
| UF-31 | P3 | **"Fees to treasury" / "Treasury fees" is the treasury's balance**, not cumulative fees; any other inflow or outflow moves it. Verify the treasury holds only fees. | `useProofValues.ts:40-46,67-73`; `ProofGrid.tsx:42`; `ReserveStrip.tsx:24` |
| UF-32 | P3 | **Number formats are inconsistent** (`usdc()` pads to 2 decimals, `formatUsdc` trims: "0.40" vs "0.4"; no thousands grouping: "10000 USDC"); "Your Fuji USDC balance (0.50) is too low." lacks the unit. See COPY.md §3. | `components/format.ts`; `lib/amount.ts:27-28,33-39`; `server/pay.ts:75-76,92`; `PayInvoice.tsx:130` |
| UF-33 | P3 | **`/pay/[id]` h1 changes by state**: "Pay invoice #N" (off), "Invoice #N" (loading/error/normal), "Invoice not found". | `PayInvoice.tsx:44,54,102,111,199` |
| UF-34 | P3 | **Connector list may show "Connect Injected"** next to discovered wallets (`injected()` + EIP-6963 discovery) — verify. | `lib/wagmi.ts:10-11`; `ConnectButton.tsx:28-32` |
| UF-35 | P3 | **Resume flash.** The first client render is `idle`, so the pay panel appears, then the journey replaces it after the resume effect. | `useJourney.ts:17,21-25` |
| UF-36 | P3 | **No dates for invoices.** "Issued on" shows a chain badge, not a date; `createdAt` is read but never displayed; the seller table has no date column. Only `/l1/tx/[hash]` (UTC) and the CSV (`time_utc`, ISO Z) show times. | `PayInvoice.tsx:211-214`; `lib/invoice.ts:10`; `SellerDashboard.tsx:190-202` |
| UF-37 | P3 | **en-US spelling.** UI uses "cancelled" (en-GB); en-US is "canceled" (the FiatToken string in `errors.ts:22` already uses "canceled"). The status name comes from the contract enum `Cancelled`; decide whether display text follows en-US. | `PayInvoice.tsx:228,286`; `Stamp.tsx:5`; `SellerDashboard.tsx:239`; `lib/invoice.ts:3` |
| UF-38 | P3 | **Header fallback has no `aria-current` and no connect button**, and the operator link appears late (after the role read), so the nav shifts. | `SiteHeader.tsx:37-43,50-65` |
| UF-39 | P3 | **Seller gas shown as 0.00 when non-zero but under 0.000001 USDC**, while the hint appears only for exactly 0. | `SellerDashboard.tsx:139-140` |
