# COPY.md: every user-visible string in `frontend/src` (son_rotus §5.3, §7)

Static extraction from `frontend/src` (paths relative to it), curated by hand from a grep pass over JSX text, attributes and string literals. Tests (`*.test.ts`), ABIs and comments are excluded. `{x}` marks an interpolated value. Status markers in the Kind column: **dev** = only on `/preview` (404 in production); **unrendered** = defined but never shown in the current UI; **wallet** = shown by the wallet, not the page; **file** = file name or CSV content.

Kinds: meta, heading, body, button, link, label, placeholder, aria-label, title-attr, sr-only, badge, status, error, hint, th (table header), caption, dt (definition term), api-error (JSON `error` from `/api/*`, shown verbatim on `/pay`), rpc-error (JSON-RPC message, shown only inside "Details"), csv.

## 1. Strings

### Layout, header, footer

| ID | file:line | String | Kind |
|---|---|---|---|
| T-001 | app/layout.tsx:15 | Ulak · USDC invoices, one signature | meta title (all pages except /l1/tx*) |
| T-002 | app/layout.tsx:16 | B2B invoice collection on Avalanche. The buyer signs once; Ulak delivers the payment. | meta description (all pages) |
| T-003 | components/site/SiteHeader.tsx:19, :55 | Ulak | link (logo) |
| T-004 | SiteHeader.tsx:21, :57 | Main | aria-label (nav) |
| T-005 | SiteHeader.tsx:23, :58 | Seller | link |
| T-006 | SiteHeader.tsx:34, :59 | Pay an invoice | link |
| T-007 | SiteHeader.tsx:36, :60 | How it works | link |
| T-008 | SiteHeader.tsx:39 | Refund queue | link (operators only) |
| T-009 | components/site/SiteFooter.tsx:5 | Ulak | body |
| T-010 | SiteFooter.tsx:6 | USDC invoices on Avalanche · Fuji testnet | body |
| T-011 | SiteFooter.tsx:7 | Source on GitHub | link |
| T-012 | SiteFooter.tsx:8 | C-Chain explorer | link |
| T-013 | SiteFooter.tsx:9 | KYC is approved manually by the Ulak operator (testnet). | body |
| T-014 | components/ConnectButton.tsx:18 | {0x1234…abcd} (6 + 4) | body; full address in `title` (:17) |
| T-015 | ConnectButton.tsx:21 | Disconnect | button |
| T-016 | ConnectButton.tsx:31 | Connecting… | button (loading) |
| T-017 | ConnectButton.tsx:31 | Connect {wallet name} | button (several wallets) |
| T-018 | ConnectButton.tsx:31 | Connect wallet | button |
| T-019 | ConnectButton.tsx:36 | No browser wallet found. Install MetaMask or Core. | error |

### Landing `/`

| ID | file:line | String | Kind |
|---|---|---|---|
| T-020 | app/page.tsx:13 | The buyer signs once; Ulak delivers the payment. | heading h1 |
| T-021 | page.tsx:15-16 | USDC invoices for exporters. Your buyer abroad pays with one signature and no AVAX. The payment crosses from Avalanche C-Chain to your Ulak L1, where only verified businesses can transact. | body (lead) |
| T-022 | page.tsx:25 | Anatolia Textiles Ltd. | body (example) |
| T-023 | page.tsx:26 | Invoice #12 | body (example) |
| T-024 | page.tsx:28 / components/receipt/Stamp.tsx:26 | Paid | badge (example stamp, `aria-hidden`) |
| T-025 | page.tsx:33 | Signed by buyer | body (example) |
| T-026 | page.tsx:34 | No gas | badge (example) |
| T-027 | page.tsx:37 | Submitted | body (example) |
| T-028 | page.tsx:41 | Relayed | body (example) |
| T-029 | page.tsx:45 | Recorded | body (example) |
| T-030 | page.tsx:51-52 | Total · 12.00 USDC | body (example) |
| T-031 | page.tsx:56 | Example receipt | figcaption |
| T-032 | page.tsx:63 | How it works | heading h2 |
| T-033 | page.tsx:65 | Four stops. Each one leaves a transaction you can open on an explorer. | body |
| T-034 | page.tsx:69 | You issue the invoice | heading h3 |
| T-035 | page.tsx:70 | Only KYC-verified wallets can send transactions on Ulak L1. | body |
| T-036 | page.tsx:74 | Your buyer signs once | heading h3 |
| T-037 | page.tsx:75 | A USDC authorization in their wallet. No AVAX, no approval, no gas. | body |
| T-038 | page.tsx:79 | Ulak carries it across | heading h3 |
| T-039 | page.tsx:80 | The payment moves from C-Chain to Ulak L1 through Avalanche's interchain messaging. | body |
| T-040 | page.tsx:84 | Paid, stamped, exported | heading h3 |
| T-041 | page.tsx:85 | The invoice is marked paid, you withdraw on Ulak L1, and your accountant downloads a CSV. | body |
| T-042 | page.tsx:92 | On-chain proof | heading h2 |
| T-043 | components/PayLookup.tsx:53 | Create an invoice | link (button style) |
| T-044 | PayLookup.tsx:66 | Pay an invoice | link (acts as button) |
| T-045 | PayLookup.tsx:70 | No AVAX for your buyer · one signature · network fees paid by Ulak | body |
| T-046 | PayLookup.tsx:91 | Got an invoice? Paste its link or number | label |
| T-047 | PayLookup.tsx:98 | Pay link or invoice number, e.g. 12 | placeholder |
| T-048 | PayLookup.tsx:108 | Open invoice | button |
| T-049 | PayLookup.tsx:83 | Enter an invoice number like 12, or paste the pay link your seller sent. | error |

### Chain badges (every page)

| ID | file:line | String | Kind |
|---|---|---|---|
| T-050 | components/receipt/ChainBadge.tsx:3 | Your wallet | badge |
| T-051 | ChainBadge.tsx:3 | C-Chain | badge (CSS uppercases to "C-CHAIN") |
| T-052 | ChainBadge.tsx:3 | Avalanche ICM | badge |
| T-053 | ChainBadge.tsx:3 | Ulak L1 | badge |

### Proof grid and reserve strip (`/`, `/ops`, `/pay`, `/seller`)

| ID | file:line | String | Kind |
|---|---|---|---|
| T-054 | components/proof/proof.ts:27 | Every USDC on Ulak L1 is backed by USDC locked on C-Chain. | body (derived) |
| T-055 | proof.ts:28 | Backing: {locked} of {supply} USDC locked on C-Chain. | body (derived) |
| T-056 | proof.ts:30 | Compare what is locked on C-Chain with what exists on Ulak L1. | body |
| T-057 | components/proof/ProofGrid.tsx:40 | Locked on C-Chain | label |
| T-058 | ProofGrid.tsx:41 | Supply on Ulak L1 | label |
| T-059 | ProofGrid.tsx:42 | Fees to treasury | label |
| T-060 | ProofGrid.tsx:11 | {value} USDC | body |
| T-061 | ProofGrid.tsx:12 | Read live on Ulak L1, block #{n} | body |
| T-062 | ProofGrid.tsx:15 + :40 | UlakGateway on Snowtrace ↗ | link (new tab) |
| T-063 | ProofGrid.tsx:21-22 | — (aria-label "no value") | body + aria-label |
| T-064 | ProofGrid.tsx:25 | Reading… | status |
| T-065 | ProofGrid.tsx:25 | Could not read | error (`role=alert`) |
| T-066 | components/proof/useProofValues.ts:52 | Not deployed in this build. | status |
| T-067 | ProofGrid.tsx:44 | Collateral pending: {x} USDC not locked yet. | body (warning) |
| T-068 | proof.ts:19-21 | UlakGateway is not deployed yet. / Read after the gateway is live. / Treasury address not configured. | unrendered (`PROOF_NOT_CONNECTED`) |
| T-069 | components/proof/ReserveStrip.tsx:12 | Reserves | aria-label (aside) |
| T-070 | ReserveStrip.tsx:14 | Locked on C-Chain {x}[ USDC] | body |
| T-071 | ReserveStrip.tsx:19 | Supply on Ulak L1 {x}[ USDC] | body |
| T-072 | ReserveStrip.tsx:24 | Treasury fees {x}[ USDC] | body |
| T-073 | ReserveStrip.tsx:6 | — / Could not read | status |
| T-074 | ReserveStrip.tsx:28 | Collateral pending: {x} USDC not locked yet | body (no final period) |
| T-075 | ReserveStrip.tsx:29 | How this is checked | link |

### `/pay/[id]`

| ID | file:line | String | Kind |
|---|---|---|---|
| T-076 | app/pay/[id]/page.tsx:8 | Loading… | status |
| T-077 | components/PayInvoice.tsx:39 | This is not a valid invoice number. | body (not found) |
| T-078 | PayInvoice.tsx:54 | Invoice not found | heading h1 |
| T-079 | PayInvoice.tsx:57 | Try another invoice | link (button style) |
| T-080 | PayInvoice.tsx:44 | Pay invoice #{id} | heading h1 (not deployed) |
| T-081 | PayInvoice.tsx:40 | Not deployed yet: KycGate address is missing. | status (unreachable arm also used for no L1 RPC) |
| T-082 | components/State.tsx:33 | Unavailable | heading-like strong |
| T-083 | PayInvoice.tsx:102, :111, :199 | Invoice #{id} | heading h1 |
| T-084 | PayInvoice.tsx:104 + State.tsx:7 | Loading the invoice from Ulak L1… | status |
| T-085 | PayInvoice.tsx:112 | Could not read the invoice on Ulak L1. | error |
| T-086 | State.tsx:17 | Details | summary |
| T-087 | PayInvoice.tsx:115 | There is no invoice with this number on Ulak L1. Check the link your seller sent. | body (not found) |
| T-088 | PayInvoice.tsx:193 | From {0x12345678…abcdef} | body |
| T-089 | components/form/KycBadge.tsx:6 | Checking KYC… / KYC verified / Not KYC-verified | badge |
| T-090 | components/receipt/Stamp.tsx:5 | Open / Partially paid / Paid / Cancelled | badge (stamp, `role=status`; CSS uppercases) |
| T-091 | lib/invoice.ts:16 | Unknown({n}) | badge (fallback) |
| T-092 | PayInvoice.tsx:201 | {x} USDC due | body (big number) |
| T-093 | PayInvoice.tsx:205-206 | Total · {x} USDC | dt / dd |
| T-094 | PayInvoice.tsx:207-208 | Paid so far · {x} USDC | dt / dd |
| T-095 | PayInvoice.tsx:209-210 | Reference · {ref} or — | dt / dd |
| T-096 | PayInvoice.tsx:211-213 | Issued on · [Ulak L1 badge] | dt / dd |
| T-097 | PayInvoice.tsx:217 | You sign once. Ulak delivers the payment. | body |
| T-098 | PayInvoice.tsx:221 | Invoice closed | aria-label |
| T-099 | PayInvoice.tsx:224 | This invoice is paid. Nothing more is due. Keep this link as your receipt. | body |
| T-100 | PayInvoice.tsx:228 | This invoice was cancelled by the seller. It cannot be paid. | body |
| T-101 | PayInvoice.tsx:236 | Pay with USDC | heading h2 |
| T-102 | PayInvoice.tsx:240 | Fuji USDC {x} | body |
| T-103 | PayInvoice.tsx:244 | This wallet is not KYC-verified on Ulak. | error (strong) |
| T-104 | PayInvoice.tsx:245 | Ulak refuses payments from unverified wallets before any USDC moves. Ask the seller to have this wallet verified, or pay from a verified one. | body |
| T-105 | PayInvoice.tsx:250 | The seller is not KYC-verified. | error (strong) |
| T-106 | PayInvoice.tsx:251 | Ulak refuses payments to this invoice until the seller is verified again. | body |
| T-107 | PayInvoice.tsx:256 | Amount to pay | label |
| T-108 | components/form/AmountInput.tsx:39 | USDC | body (unit in field) |
| T-109 | PayInvoice.tsx:261 | Partial payment. {x} USDC will still be due. | hint |
| T-110 | components/form/SigningSummary.tsx:7 | What you are signing | aria-label |
| T-111 | SigningSummary.tsx:8-9 | You authorize · {x} USDC or — | dt / dd |
| T-112 | SigningSummary.tsx:11-12 + PayInvoice.tsx:266 | To · UlakGateway {0x12345678…abcdef} (ictt: PayRouter) | dt / dd |
| T-113 | SigningSummary.tsx:14-15 | Network · Avalanche Fuji C-Chain (43113) | dt / dd |
| T-114 | SigningSummary.tsx:16-17 | Valid for · {60} minutes after you sign | dt / dd |
| T-115 | SigningSummary.tsx:18-19 | Network fee · None for you. Ulak pays it. | dt / dd |
| T-116 | PayInvoice.tsx:270 | The USDC is locked on C-Chain and the same amount is paid to the invoice on Ulak L1. | body |
| T-117 | PayInvoice.tsx:282 | Sign & pay {x} USDC | button |
| T-118 | PayInvoice.tsx:280 | Waiting for your signature… | button (loading; unreachable) |
| T-119 | PayInvoice.tsx:120 | The invoice is {Open/Partial/Paid/Cancelled}. | hint (disabled reason; unreachable) |
| T-120 | PayInvoice.tsx:122 | The seller is not KYC-verified, so Ulak cannot take payments for this invoice yet. | hint (disabled reason) |
| T-121 | PayInvoice.tsx:124 | Connect a wallet to pay. | hint (disabled reason) |
| T-122 | PayInvoice.tsx:126 | Your wallet is not KYC-verified on Ulak, so paying is disabled. | hint (disabled reason) |
| T-123 | PayInvoice.tsx:128 | Fix the amount first. | hint (disabled reason) |
| T-124 | PayInvoice.tsx:130 | Your Fuji USDC balance ({x}) is too low. | hint (disabled reason) |
| T-125 | PayInvoice.tsx:286 | You cancelled the signature in your wallet. Nothing was sent and nothing was charged. | status |
| T-126 | PayInvoice.tsx:294 | Payment receipt | heading h2 |
| T-127 | PayInvoice.tsx:296 | Each stop links to its transaction. | body |
| T-128 | components/receipt/Journey.tsx:64 | Payment journey | aria-label |
| T-129 | Journey.tsx:9 | Signed | step title |
| T-130 | Journey.tsx:10 | Submitted on C-Chain | step title |
| T-131 | Journey.tsx:11 | Relaying to Ulak | step title |
| T-132 | Journey.tsx:12 | Recorded on Ulak | step title |
| T-133 | Journey.tsx:33 | Confirm the signature in your wallet… | status |
| T-134 | Journey.tsx:37 | Signed in your wallet, no gas | status (no period) |
| T-135 | Journey.tsx:42 | · Taking longer than usual. This page keeps checking. | status |
| T-136 | Journey.tsx:42 | · waiting for confirmation | status (lower case after ·) |
| T-137 | Journey.tsx:43 | · {error} / · Failed. | error |
| T-138 | Journey.tsx:46 | Ulak is submitting your signature… | status |
| T-139 | Journey.tsx:53 | Still relaying. You can close this page and come back with the same link. | status |
| T-140 | Journey.tsx:54 | Avalanche ICM is carrying the payment to Ulak… | status |
| T-141 | Journey.tsx:56 | Delivered | status |
| T-142 | components/ExplorerLink.tsx:12 | {0x12345678…abcdef} ↗ + sr-only " (Ulak L1 transaction)" | link + sr-only |
| T-143 | ExplorerLink.tsx:17 | {0x12345678…abcdef} ↗ + sr-only " (opens the C-Chain explorer)" | link + sr-only |
| T-144 | components/CopyButton.tsx:5, :22 | Copy / Copied | button |
| T-145 | CopyButton.tsx:11 + ExplorerLink.tsx:30 | Copy address | aria-label |
| T-146 | components/receipt/Outcome.tsx:10 | Queued: returns when the C-Chain exit opens. | body (also /ops) |
| T-147 | Outcome.tsx:42 | Paid in full | heading-like strong |
| T-148 | Outcome.tsx:42 | {x} USDC received | heading-like strong |
| T-149 | Outcome.tsx:46 | Invoice #{id} is paid. Keep this link as your receipt. | body |
| T-150 | Outcome.tsx:48 | {x} USDC is still due on invoice #{id}. | body |
| T-151 | Outcome.tsx:49 | Later payments settled the rest: invoice #{id} is now paid. | body |
| T-152 | Outcome.tsx:50 | {x} USDC extra went to the refund queue (reason: Overpayment). Queued: returns when the C-Chain exit opens. | body |
| T-153 | Outcome.tsx:57 | Payment not applied: refund queued | heading-like strong |
| T-154 | Outcome.tsx:13 | Your wallet is not KYC-verified on Ulak | body (reason) |
| T-155 | Outcome.tsx:14 | This invoice is closed or the seller does not match | body (reason) |
| T-156 | Outcome.tsx:15 | You paid more than the balance due | body (reason) |
| T-157 | Outcome.tsx:16 | The seller's verification was revoked | body (reason) |
| T-158 | Outcome.tsx:58 | {reason}, so {x} USDC went to the refund queue on Ulak L1 (reason: {EnumName}). Queued: returns when the C-Chain exit opens. | body |
| T-159 | Outcome.tsx:58 | The invoice could not take the payment | body (fallback reason) |
| T-160 | Outcome.tsx:61 | Delivered to the Ulak treasury | heading-like strong (ictt only) |
| T-161 | Outcome.tsx:62 | The invoice contract refused the payment, so {x} USDC went to the Ulak treasury on Ulak L1. Contact the seller. | body (ictt only) |
| T-162 | Outcome.tsx:65 | Not executed on Ulak L1 | heading-like strong |
| T-163 | Outcome.tsx:66 | The message reached Ulak L1 but did not execute. It can be retried there. | body |
| T-164 | Outcome.tsx:69 | Delivered, no invoice event | heading-like strong |
| T-165 | Outcome.tsx:70 | The message reached Ulak L1, but no invoice event was found. Contact the seller with the transaction link above. | body |
| T-166 | Outcome.tsx:80 | Pay the remaining {x} USDC | button |
| T-167 | Outcome.tsx:83 | Pay a different amount | button (link style) |
| T-168 | Outcome.tsx:97 | Payment not completed | heading-like strong |
| T-169 | Outcome.tsx:98 | Something went wrong. | error (fallback) |
| T-170 | Outcome.tsx:100 | Try again | button |
| T-171 | lib/journey.ts:74 | The C-Chain transaction reverted. | error |
| T-172 | lib/journey.ts:75 | No cross-chain message in the C-Chain transaction. | error |
| T-173 | lib/journey.ts:67 | You rejected the signature in the wallet. | unrendered (rejected journey is hidden) |
| T-174 | lib/journey.ts:94-112 | `describe()`: Ready to sign. / Confirm the signature in your wallet. / Signed. Sending the payment... / Payment sent on Fuji C-Chain. Waiting for the receipt... / Bridging to the Ulak L1... / The bridge is taking longer than usual. Your payment is safe; this page keeps checking. / The C-Chain receipt is taking longer than usual. This page keeps checking. / Payment recorded. The overpaid part was not applied. {note} / Payment recorded on the invoice. / The payment could not be applied to the invoice. {note} / The invoice contract refused the payment; the funds went to the Ulak treasury on the L1. Contact the seller. / The message reached the L1 but did not execute. It can be retried there. / The message reached the L1, but no invoice event was found. / The refund is queued on the L1 and will be sent back to your C-Chain address. / Queued: returns when the C-Chain exit opens. | unrendered |
| T-175 | lib/bridge/teleporter.ts:40 | Payment API error ({status}) | error |
| T-176 | lib/wallet-client.ts:14 | The wallet is not connected. | error |
| T-177 | lib/chain-switch.ts:13 | Unknown chain {id} | error |
| T-178 | lib/chain-switch.ts:51 | The Ulak L1 RPC URL is not configured (NEXT_PUBLIC_L1_RPC_URL), so it cannot be added to the wallet. | error |
| T-179 | lib/chain-switch.ts:57 | The wallet is still on chain {n}. | error |
| T-180 | lib/domain.ts:30 | USDC domain mismatch: the token's DOMAIN_SEPARATOR does not match Fuji (43113). | error |
| T-181 | lib/bridge/index.ts:12 | The Ulak L1 RPC is not configured (NEXT_PUBLIC_L1_RPC_URL). | status (not deployed) |
| T-182 | config/contracts.ts:46 | Not deployed yet: InvoiceBook, UlakGateway or UlakMinter address is missing. | status |
| T-183 | config/contracts.ts:50 | Not deployed yet: InvoiceBook, NativeTokenRemote or PayRouter address is missing. | status (ictt) |
| T-184 | config/chains.ts:16-17 | Ulak L1 / USDC (symbol USDC, 18 decimals) | wallet (add-chain dialog) |
| T-185 | config/chains.ts:11, :20 | Snowtrace / Builder Hub Explorer | wallet (explorer name) |

### Amount and reference parsing (`/pay`, `/seller`)

| ID | file:line | String | Kind |
|---|---|---|---|
| T-186 | lib/amount.ts:17 | Enter an amount. | error |
| T-187 | lib/amount.ts:18 | The amount cannot be negative. | error |
| T-188 | lib/amount.ts:20 | Use digits and one decimal separator, e.g. 12.50 | error (no period) |
| T-189 | lib/amount.ts:23 | USDC has at most 6 decimals. | error |
| T-190 | lib/amount.ts:24, :26 | The amount is too large. | error |
| T-191 | lib/amount.ts:27 | The minimum is {0.01} USDC. | error |
| T-192 | lib/amount.ts:28 | The maximum is {x} USDC. | error (x unpadded, e.g. "0.4", "10000") |
| T-193 | lib/ref.ts:9 | The reference is longer than 31 bytes. | error |

### Wallet / revert messages (`lib/errors.ts`, shown on `/pay`, `/seller`, `/api/pay`)

| ID | file:line | String | Kind |
|---|---|---|---|
| T-194 | lib/errors.ts:7 | The minimum payment is 0.01 USDC. | error (BelowMinimumPayment) |
| T-195 | errors.ts:8 | The signed nonce does not match this invoice, seller, amount and salt. | error |
| T-196 | errors.ts:10 | This address is not KYC-verified. | error (NotVerified) |
| T-197 | errors.ts:11 | The minimum invoice is 0.01 USDC. | error |
| T-198 | errors.ts:12 | The amount must be greater than zero. | error |
| T-199 | errors.ts:13 | Only the seller of this invoice can do that. | error |
| T-200 | errors.ts:14 | The invoice is not open. | error |
| T-201 | errors.ts:15 | There is nothing to withdraw. | error |
| T-202 | errors.ts:16 | Only an operator can send refunds. | error (dead in oneway: no refund button) |
| T-203 | errors.ts:17 | This refund was already sent. | error (dead in oneway) |
| T-204 | errors.ts:19 | The signature is not valid for this payment. | error |
| T-205 | errors.ts:20 | The signature has expired. Sign again. | error |
| T-206 | errors.ts:21 | The signature is not valid yet. | error |
| T-207 | errors.ts:22 | This signature was already used. | error |
| T-208 | errors.ts:23 | The signature names a different receiver. | error |
| T-209 | errors.ts:24 | The buyer's USDC balance on Fuji is too low. | error |
| T-210 | errors.ts:25 | USDC transfers are paused. | error |
| T-211 | errors.ts:27 | The bridge is not ready yet (collateral missing). | error (ictt) |
| T-212 | errors.ts:31 | The transaction would revert: {ErrorName} | error (no period; raw name) |
| T-213 | errors.ts:48 | You rejected the request in the wallet. | error |

### `/seller`

| ID | file:line | String | Kind |
|---|---|---|---|
| T-214 | app/seller/page.tsx:8; SellerDashboard.tsx:37 | Invoices | heading h1 |
| T-215 | components/NotDeployed.tsx:9 | Not deployed yet: {invoiceBook, kycGate} has no address in this build. | status (camelCase ids; "has" with a plural list) |
| T-216 | NotDeployed.tsx:11 | The Ulak L1 RPC is not configured (NEXT_PUBLIC_L1_RPC_URL). | status |
| T-217 | SellerDashboard.tsx:39 | Issued on [Ulak L1] · chain 362699 | body |
| T-218 | SellerDashboard.tsx:45 | {0x1234…abcd} (6 + 4), full in `title` (:44) | body + title-attr |
| T-219 | SellerDashboard.tsx:61 | Connect your wallet (top right) to issue invoices and see your ledger. | body (empty) |
| T-220 | SellerDashboard.tsx:102 | Allowlisted · KYC verified / Not allowlisted / Allowlisted · not KYC-verified | badge |
| T-221 | SellerDashboard.tsx:109 | Could not read your status on Ulak L1. | error |
| T-222 | SellerDashboard.tsx:112 | This wallet is not KYC-verified. | error (strong) |
| T-223 | SellerDashboard.tsx:114-115 | It can send transactions, but createInvoice reverts with NotVerified, and Ulak refuses payments to your invoices until you are verified again. | body |
| T-224 | SellerDashboard.tsx:330 | This wallet cannot create invoices. | error (strong) |
| T-225 | SellerDashboard.tsx:332 | It is not on the Ulak L1 allowlist (role 0), so the chain refuses its transactions before they reach a block. Ask the operator to approve it. | body |
| T-226 | SellerDashboard.tsx:335 | Send anyway | button (warn) |
| T-227 | SellerDashboard.tsx:334 | Sending… | button (loading) |
| T-228 | SellerDashboard.tsx:337 | Sends the transaction so you can see the chain's answer. | hint |
| T-229 | SellerDashboard.tsx:341 | Issue a new invoice | heading h2 |
| T-230 | SellerDashboard.tsx:352 | Amount | label |
| T-231 | SellerDashboard.tsx:353 | 12.00 | placeholder |
| T-232 | SellerDashboard.tsx:356 | Enter an amount, e.g. 12 or 12.50. | error |
| T-233 | SellerDashboard.tsx:361 | Your invoice number | label |
| T-234 | SellerDashboard.tsx:368 | Optional, up to 31 bytes. It goes into the accountant's CSV. | hint |
| T-235 | SellerDashboard.tsx:380 | Create invoice | button |
| T-236 | SellerDashboard.tsx:378 | Creating on Ulak L1… / Confirm in your wallet… | button (loading) |
| T-237 | SellerDashboard.tsx:376 | Locked: this wallet is not on the Ulak allowlist, so the chain will refuse its transactions. | hint (disabled reason) |
| T-238 | SellerDashboard.tsx:391 | Invoice #{id} | body (printed receipt) |
| T-239 | SellerDashboard.tsx:395-396 | Amount · {x} USDC | body |
| T-240 | SellerDashboard.tsx:399-400 | Reference · {ref} or — | body |
| T-241 | SellerDashboard.tsx:403 | Transaction | body |
| T-242 | SellerDashboard.tsx:408 | {origin}/pay/{id} | body (pay link) |
| T-243 | SellerDashboard.tsx:273 | Copy pay link / Copied | button |
| T-244 | SellerDashboard.tsx:129 | Available to withdraw | heading h2 |
| T-245 | SellerDashboard.tsx:131 + State.tsx:7 | Loading your balance… | status |
| T-246 | SellerDashboard.tsx:135 | {x} USDC | body |
| T-247 | SellerDashboard.tsx:434 | Withdraw {x} USDC / Withdraw | button |
| T-248 | SellerDashboard.tsx:431 | Withdrawing… | button (loading) |
| T-249 | SellerDashboard.tsx:429 | Nothing to withdraw yet. Paid invoices add to this balance. | hint (disabled reason) |
| T-250 | SellerDashboard.tsx:436 | Paid out on Ulak L1. | status (success) |
| T-251 | SellerDashboard.tsx:139-140 | Gas on Ulak L1: {x} USDC[. You need a little to send transactions.] | body |
| T-252 | SellerDashboard.tsx:149 | Ledger | heading h2 |
| T-253 | SellerDashboard.tsx:152 | Download CSV | button |
| T-254 | SellerDashboard.tsx:157 + State.tsx:7 | Loading your invoices from Ulak L1… | status |
| T-255 | SellerDashboard.tsx:159 | Could not read invoices from Ulak L1. | error |
| T-256 | SellerDashboard.tsx:161 | Retry | button |
| T-257 | SellerDashboard.tsx:165 | No invoices yet. Create one and send the pay link to your buyer. | body (empty) |
| T-258 | SellerDashboard.tsx:189 | Invoices | caption (sr-only) |
| T-259 | SellerDashboard.tsx:192-200 | No. / Reference / Total (USDC) / Paid / Status / Actions (sr-only) | th (CSS uppercases) |
| T-260 | SellerDashboard.tsx:212-221 | #{id} / — / … / Partially paid / Open / Paid / Cancelled | body / badge |
| T-261 | SellerDashboard.tsx:223 | Open | link |
| T-262 | SellerDashboard.tsx:228 | Cancel | button |
| T-263 | SellerDashboard.tsx:242 | Cancel invoice | heading h3 (dialog) |
| T-264 | SellerDashboard.tsx:243 | Cancel invoice #{id}? The pay link stops working. This cannot be undone. | body (dialog) |
| T-265 | SellerDashboard.tsx:244 | Keep invoice | button |
| T-266 | SellerDashboard.tsx:245 | Cancel invoice | button (danger) |
| T-267 | SellerDashboard.tsx:239 | Invoice cancelled. | status (success) |
| T-268 | SellerDashboard.tsx:151 | ulak-{0xFullAddress}.csv | file |
| T-269 | components/WriteStatus.tsx:16 | Done. | status (default success; not used) |
| T-270 | WriteStatus.tsx:28 | Confirm in your wallet… | status |
| T-271 | WriteStatus.tsx:35 | The transaction would fail, so it was not sent. | body |
| T-272 | WriteStatus.tsx:37 | Send anyway | button (warn) |
| T-273 | WriteStatus.tsx:39 | Sends it so you can see the chain's answer. | hint |
| T-274 | WriteStatus.tsx:45 | Rejected by Ulak L1 before reaching a block | error (no period) |
| T-275 | WriteStatus.tsx:47 | There is no explorer link: the transaction never entered the chain. | body |
| T-276 | WriteStatus.tsx:58 | Sent {tx}, waiting for Ulak L1… | status |
| T-277 | WriteStatus.tsx:70 | Reverted on Ulak L1: {tx} | error |

### `/ops`

| ID | file:line | String | Kind |
|---|---|---|---|
| T-278 | app/ops/page.tsx:7; OpsDashboard.tsx:26 | Refund queue | heading h1 |
| T-279 | OpsDashboard.tsx:34 | This page is for Ulak operators. Connect an operator wallet (top right). | body (empty) |
| T-280 | OpsDashboard.tsx:42 + State.tsx:7 | Loading your operator role… | status |
| T-281 | OpsDashboard.tsx:49 | Could not read the operator role on Ulak L1. | error |
| T-282 | OpsDashboard.tsx:57 | This page is for Ulak operators. The connected address is not an InvoiceBook operator. | body |
| T-283 | OpsDashboard.tsx:65 | Proof of backing | heading h2 |
| T-284 | OpsDashboard.tsx:81 | Queued refunds[ ({n} pending)] | heading h2 |
| T-285 | OpsDashboard.tsx:82 | Read only. Refunds wait on Ulak L1 until the C-Chain exit opens. | body |
| T-286 | OpsDashboard.tsx:84 + State.tsx:7 | Loading refunds… | status |
| T-287 | OpsDashboard.tsx:86 | Could not read refunds on Ulak L1. | error |
| T-288 | OpsDashboard.tsx:88 | No refunds. | body (empty) |
| T-289 | OpsDashboard.tsx:92 | Refund queue | caption (sr-only) |
| T-290 | OpsDashboard.tsx:95-102 | # / Buyer / Amount (USDC) / Invoice / Reason / State | th |
| T-291 | OpsDashboard.tsx:114 + lib/invoice.ts:5 | BuyerNotVerified / InvalidInvoice / Overpayment / SellerNotVerified / Unknown({n}) | body (enum, mono) |
| T-292 | OpsDashboard.tsx:115 | Sent from Ulak · awaiting relay to C-Chain | body (unreachable in oneway) |
| T-293 | OpsDashboard.tsx:137 | KYC and L1 access | heading h2 |
| T-294 | OpsDashboard.tsx:138 | Read only. Changes go through contracts/script/ops/access.sh (KycGate and txAllowList together). | body |
| T-295 | OpsDashboard.tsx:140 | Address | label |
| T-296 | OpsDashboard.tsx:141 | 0x… | placeholder |
| T-297 | OpsDashboard.tsx:143 | Not an address. | error |
| T-298 | OpsDashboard.tsx:146 + State.tsx:7 | Loading access… | status |
| T-299 | OpsDashboard.tsx:148 | Could not read. | error |
| T-300 | OpsDashboard.tsx:151-158 | Address / KYC / Verified / Not verified / txAllowList | dt / dd |
| T-301 | lib/data.ts:16 | None / Enabled / Admin / Manager | dd (role) |

### `/l1/tx` and `/l1/tx/[hash]`

| ID | file:line | String | Kind |
|---|---|---|---|
| T-302 | app/l1/tx/page.tsx:7 | Ulak L1 transactions · Ulak | meta title |
| T-303 | app/l1/tx/page.tsx:14 | [Ulak L1] chain 362699 | body |
| T-304 | app/l1/tx/page.tsx:16 | Ulak L1 transactions | heading h1 |
| T-305 | app/l1/tx/page.tsx:18-19 | Each page reads the receipt straight from the public Ulak L1 RPC and decodes Ulak's events. Every Ulak L1 link in the app opens one, for example the last step of a paid invoice. | body (link "paid invoice" → /pay/1) |
| T-306 | components/L1TxLookup.tsx:32 | Transaction hash on Ulak L1 | label |
| T-307 | L1TxLookup.tsx:39 | 0x… | placeholder |
| T-308 | L1TxLookup.tsx:49 | Open transaction | button |
| T-309 | L1TxLookup.tsx:25 | Enter a transaction hash: 0x followed by 64 hex characters. | error |
| T-310 | app/l1/tx/[hash]/page.tsx:5 | Ulak L1 transaction · Ulak | meta title |
| T-311 | app/l1/tx/[hash]/page.tsx:10 | Loading… | status |
| T-312 | components/L1Tx.tsx:60 | [Ulak L1] transaction · chain 362699 | body |
| T-313 | L1Tx.tsx:62 | Ulak L1 transaction | heading h1 |
| T-314 | L1Tx.tsx:64 | {hash as typed in the URL} | body (code) |
| T-315 | L1Tx.tsx:65 | Copy hash (aria-label "Copy hash transaction hash") | button + aria-label |
| T-316 | L1Tx.tsx:74 | This is not a transaction hash (0x followed by 64 hex characters). | error |
| T-317 | L1Tx.tsx:81 | The Ulak L1 RPC is not configured (NEXT_PUBLIC_L1_RPC_URL). | status |
| T-318 | L1Tx.tsx:89 | Read from the Ulak L1 RPC | heading h2 |
| T-319 | L1Tx.tsx:91 + State.tsx:7 | Loading the receipt… | status |
| T-320 | L1Tx.tsx:93 | Could not read the transaction from Ulak L1. | error |
| T-321 | L1Tx.tsx:95 | Retry | button |
| T-322 | L1Tx.tsx:99 | No receipt for this hash on Ulak L1 (chain 362699). It may be pending, on another chain, or never sent. | body (empty) |
| T-323 | L1Tx.tsx:103-114 | Status / Block / Time (UTC) / From / To / Gas used | dt |
| T-324 | L1Tx.tsx:104 | Success / Reverted | dd |
| T-325 | L1Tx.tsx:106 | #{block} | dd |
| T-326 | L1Tx.tsx:108 | {YYYY-MM-DD HH:MM:SS} | dd (UTC, no zone suffix in the value) |
| T-327 | L1Tx.tsx:112 | Contract creation {0x…} | dd |
| T-328 | L1Tx.tsx:116 | Events ({n}) | heading h3 |
| T-329 | L1Tx.tsx:118 | No events. | body (empty) |
| T-330 | L1Tx.tsx:125 | {EventName} / Unknown event · from {0xFullAddress} | body |
| T-331 | L1Tx.tsx:130-131 | {arg name} / {value; structs as JSON} | dt / dd |
| T-332 | L1Tx.tsx:137 | topic0 {0x…} | body |
| T-333 | L1Tx.tsx:150 | Check it yourself | heading h2 |
| T-334 | L1Tx.tsx:151 | The same receipt, straight from the public Ulak L1 RPC: | body |
| T-335 | L1Tx.tsx:36-37 | `curl -s -X POST -H 'content-type: application/json' --data '{"jsonrpc":"2.0","id":1,"method":"eth_getTransactionReceipt","params":["{hash}"]}' ${NEXT_PUBLIC_L1_RPC_URL}` | body (pre; value of the env var not recorded here) |
| T-336 | L1Tx.tsx:153 | Copy command (aria-label "Copy command RPC command") | button + aria-label |
| T-337 | L1Tx.tsx:155-159 | Also on the Builder Hub explorer. It opens only after you add Ulak L1 (chain 362699) in your Builder Console; otherwise it says "Chain Not Found". | body + link "Builder Hub explorer" |

### `/preview` (dev only)

| ID | file:line | String | Kind |
|---|---|---|---|
| T-338 | app/preview/PreviewStates.tsx:60 | View states | dev h1 |
| T-339 | PreviewStates.tsx:61 | Example data for development only. Hashes and addresses are placeholders, not real transactions. | dev banner |
| T-340 | PreviewStates.tsx:63,72,84,90,97 | Stamps / Journey: {key} / Proof: {key} / L1 write states / Buttons and badges | dev h2 + aria-label |
| T-341 | PreviewStates.tsx:74 | Payment receipt | dev h3 (h2 on the real page) |
| T-342 | PreviewStates.tsx:38 | The paying address is not KYC-verified on Ulak. | dev |
| T-343 | PreviewStates.tsx:91 | Not allowed / cannot issue transaction from non-allow listed address: {addr} | dev |
| T-344 | PreviewStates.tsx:92 | Your wallet is not KYC-verified on Ulak (NotVerified). | dev (the real NotVerified text is T-196) |
| T-345 | PreviewStates.tsx:99-101 | Sign & pay 7 USDC / Sign & pay | dev (real page prints "7.00 USDC") |

### API responses (`/api/pay` errors are shown verbatim in "Payment not completed")

| ID | file:line | String | Kind |
|---|---|---|---|
| T-346 | app/api/pay/route.ts:13 | Too many requests. Wait a minute and try again. | api-error 429 |
| T-347 | server/platform.ts:22 | Payments are not configured on this server. | api-error 503 |
| T-348 | server/platform.ts:23 | Not deployed yet: contract addresses are missing. | api-error 503 |
| T-349 | server/platform.ts:24 | The Ulak L1 RPC is not configured. | api-error 503 |
| T-350 | app/api/pay/route.ts:22 | The body must be JSON. | api-error 400 |
| T-351 | server/pay.ts:70 | {field}: must be a decimal integer string / must fit in uint256 / must be an address / must be 32 bytes hex / must be a hex signature (`:21-27`), or zod 4 default text for missing / extra keys | api-error 400 (developer wording) |
| T-352 | server/pay.ts:75 | The minimum payment is 0.01 USDC. | api-error 400 |
| T-353 | server/pay.ts:76 | The maximum payment is 10000 USDC. | api-error 400 (no grouping) |
| T-354 | server/pay.ts:79 | The signed nonce does not match this invoice, seller, amount and salt. | api-error 400 |
| T-355 | server/pay.ts:82 | The signature has expired or is about to. Sign again. | api-error 400 |
| T-356 | server/pay.ts:83 | The signature is not valid yet (validAfter must be in the past). | api-error 400 |
| T-357 | server/pay.ts:90 | This invoice is not open for payment, or the seller does not match. | api-error 409 |
| T-358 | server/pay.ts:92 | The amount is more than the open balance ({x} USDC). | api-error 409 (x unpadded) |
| T-359 | server/pay.ts:94 | The paying address is not KYC-verified on Ulak. | api-error 409 |
| T-360 | server/pay.ts:95 | The seller is not KYC-verified on Ulak. | api-error 409 |
| T-361 | server/pay.ts:97 | Could not read the invoice on the Ulak L1: {error} | api-error 503 ("the Ulak L1") |
| T-362 | server/pay.ts:102 | This signature was already used. | api-error 409 |
| T-363 | server/pay.ts:104 | Could not reach Fuji: {error} | api-error 503 |
| T-364 | server/pay.ts:117 | {readableError}, e.g. T-194…T-213 | api-error 422 |
| T-365 | server/pay.ts:123 | The payment could not be sent: {error} Your signature was not used; you can retry. | api-error 502 |
| T-366 | app/api/pay/route.ts:30 | Unexpected server error. | api-error 500 |
| T-367 | app/api/l1/route.ts:16 | The Ulak L1 RPC is not configured. | api-error 503 |
| T-368 | app/api/l1/route.ts:18 | Too many requests. Wait a minute and try again. | rpc-error −32005 (HTTP 429) |
| T-369 | app/api/l1/route.ts:21 | Request too large. | rpc-error −32600 (413) |
| T-370 | app/api/l1/route.ts:26 | Parse error. | rpc-error −32700 (400) |
| T-371 | app/api/l1/route.ts:29 | A batch holds 1 to 50 requests. | rpc-error −32600 (400) |
| T-372 | server/l1-read.ts:173 | The Ulak L1 RPC is busy. Try again in a few seconds. | rpc-error −32005 |
| T-373 | server/l1-read.ts:222 | Invalid JSON-RPC request. | rpc-error −32600 |
| T-374 | server/l1-read.ts:224 | {method} is not available here: this endpoint only reads. | rpc-error −32601 |
| T-375 | config/env.ts:7, :14, :29 | Invalid address in env: {v} / Invalid integer in env: {v} / Unsupported NEXT_PUBLIC_BRIDGE_MODE: {v} | build / startup error |

### CSV export (`lib/csv.ts`)

| ID | file:line | String | Kind |
|---|---|---|---|
| T-376 | lib/csv.ts:44 | invoice_id,event,ref,amount_usdc,paid_usdc,status,buyer,tx_hash,time_utc | csv header |
| T-377 | lib/csv.ts:19, :33-37 | event: created / payment / refund_queued / cancelled / withdrawn | csv |
| T-378 | lib/csv.ts:33-37 | status: Open / {None, Open, Partial, Paid, Cancelled} / Refund: {EnumName} / Cancelled / Withdrawn | csv ("Partial", not "Partially paid") |
| T-379 | lib/csv.ts:58-63 | amounts `formatUsdc` ("12.5", "12"); time ISO 8601 with `Z` ("2026-12-04T10:00:00.000Z") | csv |
| T-380 | lib/csv.ts:48 | leading `'` on cells starting with = + - @ tab CR | csv (formula guard) |

## 2. Glossary as the code uses it

| Term | Used as | Where | Notes |
|---|---|---|---|
| **Ulak** | the product / company; also the actor that "delivers", "pays the fee", "refuses payments" | everywhere | Also used alone for the chain: "Relaying to Ulak", "Recorded on Ulak" (Journey.tsx:11-12), "Avalanche ICM is carrying the payment to Ulak…" (:54), "Sent from Ulak" (OpsDashboard.tsx:115), "Your wallet is not KYC-verified on Ulak" |
| **Ulak L1** | the Avalanche L1, chain id 362699, native token USDC (18 decimals) | badges, headings, most copy | Variants: "your Ulak L1" (page.tsx:15), "the Ulak L1" (server/pay.ts:97, journey `describe()`), "the L1" (unrendered `describe()`), "L1" alone ("KYC and L1 access", OpsDashboard.tsx:137) |
| **C-Chain** | Avalanche Fuji C-Chain (43113) where USDC is locked | badges, journey, proof | Variants: "Avalanche C-Chain" (page.tsx:15), "Avalanche Fuji C-Chain (43113)" (SigningSummary.tsx:15), "Fuji C-Chain" (unrendered), "Fuji" alone ("Fuji USDC", "Could not reach Fuji", "Fuji testnet") |
| **Fuji** | the testnet; also used for the C-Chain | "Fuji USDC" balance, footer, API errors | Mixed with C-Chain for the same chain on the same page (/pay: "Fuji USDC {x}" next to "locked on C-Chain") |
| **USDC** | the token on C-Chain (6 decimals) and the native coin on Ulak L1 (18 decimals) | everywhere | One name for two assets; "Gas on Ulak L1: {x} USDC" |
| **Avalanche ICM / interchain messaging** | the relay step | badge "Avalanche ICM", landing "Avalanche's interchain messaging", "cross-chain message" (journey.ts:75) | Three names for one thing; "Teleporter" never shown |
| **invoice** | an InvoiceBook record, identified by **Invoice #N** (on-chain id) | everywhere | "invoice number" means the id on the landing (T-046/T-047/T-049) but the seller's free-text `ref` on `/seller` (T-233) |
| **Reference** | the seller's free text (≤ 31 bytes) | /pay "Reference", seller table "Reference", printed receipt, CSV `ref` | Labeled "Your invoice number" in the create form |
| **pay link** | `{origin}/pay/{id}` | "Copy pay link", "send the pay link", "paste the pay link", "Pay link or invoice number" | Also "this link", "the same link" (Journey) |
| **signature / authorization** | the buyer's EIP-3009 ReceiveWithAuthorization | "one signature", "Sign & pay", "A USDC authorization in their wallet", "You authorize" | |
| **KYC-verified** | `KycGate.isVerified` | badges, notes, errors | Variants: "KYC verified" (no hyphen, badges T-089, T-220), "KYC-verified", "verified", "Verified" (ops) |
| **allowlist / txAllowList** | subnet-evm tx allow list | seller notes, ops | Variants: "allowlist", "Ulak L1 allowlist", "Ulak allowlist", "Allowlisted", "txAllowList", "allow list" (matched in WriteStatus.tsx:7), "role 0" |
| **operator** | `InvoiceBook.isOperator` | /ops, footer, seller note | "Ulak operator", "operator wallet", "InvoiceBook operator", "the operator" |
| **refund queue / queued refund** | InvoiceBook refunds that cannot leave the L1 yet | /pay outcome, /ops | Page h1 and nav "Refund queue", section h2 "Queued refunds", proof page also titled "Refund queue" though it holds proof and access lookup |
| **C-Chain exit** | the missing L1 → C-Chain path | "Queued: returns when the C-Chain exit opens." | Not explained anywhere in the UI |
| **treasury** | rewardManager reward address on the L1 | proof, outcome | "Fees to treasury" (grid) vs "Treasury fees" (strip) vs "Ulak treasury" |
| **Locked on C-Chain / Supply on Ulak L1 / Collateral** | proof of backing | proof grid, strip | "Collateral pending" appears without defining collateral |
| **Partial** | invoice status 2 | "Partially paid" (stamp, table), "Partial" (CSV), "Partial payment." (hint) | |
| **Paid out** | seller withdraw | "Paid out on Ulak L1." | vs "Withdraw" button |
| **network fee / gas / AVAX** | | "No AVAX", "no gas", "Network fee: None for you. Ulak pays it.", "Gas on Ulak L1" | |

## 3. Inconsistencies

**Chain and product names**
- "Ulak" vs "Ulak L1" for the chain on the same receipt: step titles "Relaying to Ulak" / "Recorded on Ulak" (Journey.tsx:11-12) vs badge "Ulak L1" and "Not executed on Ulak L1".
- "Ulak L1" vs "the Ulak L1" (server/pay.ts:97; describe()) vs "your Ulak L1" (page.tsx:15) vs "L1" (OpsDashboard.tsx:137).
- "C-Chain" vs "Avalanche C-Chain" vs "Avalanche Fuji C-Chain (43113)" vs "Fuji" for one chain; "Fuji USDC {x}" (PayInvoice.tsx:240) on a page that otherwise says C-Chain.
- Landing example lines "Submitted / Relayed / Recorded" (page.tsx:37-45) vs real journey "Submitted on C-Chain / Relaying to Ulak / Recorded on Ulak"; example "Signed by buyer" vs real "Signed".
- Relay mechanism: "Avalanche ICM", "Avalanche's interchain messaging", "cross-chain message".

**Same state, different words**
- Signature refusal: "You cancelled the signature in your wallet." (PayInvoice.tsx:286), "You rejected the signature in the wallet." (journey.ts:67, unrendered), "You rejected the request in the wallet." (errors.ts:48).
- KYC: "KYC verified" (badge) vs "KYC-verified" (sentences) vs "Not KYC-verified" (badge, hyphen) vs "Verified" (ops).
- Buyer not verified: "This wallet is not KYC-verified on Ulak." (T-103), "Your wallet is not KYC-verified on Ulak, so paying is disabled." (T-122), "The paying address is not KYC-verified on Ulak." (T-359), "This address is not KYC-verified." (T-196), "Your wallet is not KYC-verified on Ulak" (T-154).
- Partial: "Partially paid" (stamp/table) vs "Partial" (CSV status, statusName in the unreachable blocker T-119).
- Treasury: "Fees to treasury" (T-059) vs "Treasury fees" (T-072).
- Collateral line: with period on the grid (T-067), without on the strip (T-074).
- Retry actions: "Retry" (T-256, T-321) vs "Try again" (T-170).
- Allowlist: "allowlist", "Ulak L1 allowlist", "Ulak allowlist", "txAllowList", "Not allowlisted", "role 0".
- /ops page: h1 and nav "Refund queue" while the page leads with "Proof of backing" and has "KYC and L1 access".
- Heading on /pay: "Pay invoice #N" vs "Invoice #N" vs "Invoice not found".
- "Could not read" (proof, ops lookup "Could not read.") vs "Could not read the … on Ulak L1." elsewhere.
- Dev preview strings differ from the real ones (T-344 vs T-196; T-345 "7 USDC" vs "7.00 USDC"; T-341 h3 vs h2).

**Capitalization**
- Buttons and headings are sentence case throughout (good). Exceptions: stamps, chain badges and table headers are uppercased by CSS (`text-transform`), so screen readers read "Ulak L1" while sighted users see "ULAK L1".
- Mid-sentence status names would be capitalized: "The invoice is Paid." (T-119, unreachable).
- Enum names shown as text: "BuyerNotVerified", "Overpayment" (T-152, T-158, T-291), "NotVerified", "createInvoice" (T-223), "Unknown(n)".
- Nav mixes nouns and verbs: "Seller" / "Pay an invoice" / "How it works" / "Refund queue".

**Punctuation**
- Missing final period on sentences that elsewhere have one: "Use digits and one decimal separator, e.g. 12.50" (T-188), "Rejected by Ulak L1 before reaching a block" (T-274), "Collateral pending: … not locked yet" (T-074), "The transaction would revert: X" (T-212), "Could not read" (T-065), "Signed in your wallet, no gas" (T-134).
- Ellipsis: "…" (U+2026) in rendered UI; "..." (three dots) in `describe()` (unrendered).
- Middle dot "·" used as a separator in badges, the footer, the landing tagline and titles; journey uses " · waiting for confirmation" (lower case) next to " · Taking longer than usual." (capital).
- "e.g." used in four strings; consistent.
- Mixed en-GB "cancelled" (UI) and en-US "canceled" (FiatToken string, errors.ts:22). en-US target → "canceled" (UF-37).

**Numbers and amounts**
- UI amounts use `usdc()` (≥ 2 decimals: "12.00", "0.0021"); errors, API messages and the CSV use `formatUsdc` (trimmed: "12", "0.4"). Example: amount field error "The maximum is 0.4 USDC." next to "0.40 USDC due".
- No thousands separators anywhere: "10000 USDC" (T-192, T-353), large balances unreadable.
- Unit placement: "{x} USDC" almost everywhere; "Fuji USDC {x}" (T-102) puts the unit first; "Your Fuji USDC balance ({x}) is too low." (T-124) has no unit after the number; "{x} USDC due" puts "USDC due" in a smaller font.
- Table headers put the unit in the header for one column only: "Total (USDC)" but "Paid" (no unit) in the same table.
- Gas shows "0.00 USDC" for any balance below 0.000001 USDC (floor).
- Block numbers "#N", invoice ids "#N", refund ids plain "N" (ops table `#` column).

**Dates and time zones**
- Only `/l1/tx/[hash]` ("Time (UTC)", value without zone suffix) and the CSV (`time_utc`, ISO with `Z`) show times. Invoices never show a creation date; "Issued on" shows a chain badge instead (T-096).
- "Valid for 60 minutes after you sign" gives a duration, not an expiry time or zone.

**Address and hash shortening**
- `0x1234…abcd` (6 + 4) in ConnectButton.tsx:5 and SellerDashboard.tsx:30.
- `0x123456…abcdef` (8 + 6) in ExplorerLink.tsx:5 for addresses (seller on /pay, UlakGateway in the summary, ops buyers) and all tx hashes.
- Full addresses in ops lookup result, `/l1/tx` From/To/event emitters, CSV file name.
- NOTES-ui.md describes the summary as "UlakGateway 0x16A5…" (4 hex), which matches neither.
- Case: ConnectButton and seller title use the checksummed address; `/l1/tx` lowercases the hash on lookup (L1TxLookup.tsx:8) but shows whatever case the URL has (L1Tx.tsx:64).

**Explorer naming**
- "C-Chain explorer" (footer), "Snowtrace" (proof link), "(opens the C-Chain explorer)" (sr-only), "Builder Hub explorer", "an explorer" (landing).

## 4. Factual claims in copy and the code that makes them true or false

| # | Claim (ID) | Verdict from code | Evidence |
|---|---|---|---|
| C-1 | "No AVAX for your buyer" (T-045), "No AVAX, no approval, no gas" (T-037) | **True for buyers.** The buyer only signs EIP-712 typed data; the platform key submits `pay` on Fuji and pays gas; the buyer's wallet only switches chain. Needs Fuji USDC and KYC. | `PayInvoice.tsx:140-151`; `lib/bridge/teleporter.ts:33-42`; `server/pay.ts:107-121`; `server/platform.ts:26-41` |
| C-2 | "one signature" (T-001, T-045), "signs once" (T-020, T-036, T-097) | **True per payment** (one `signTypedData`). The buyer may also see a connect prompt and a switch/add-network prompt; each partial payment needs its own signature. | `PayInvoice.tsx:133-176`; `lib/chain-switch.ts:40-58` |
| C-3 | "network fees paid by Ulak" (T-045), "Network fee: None for you. Ulak pays it." (T-115) | **True for the buyer's payment** (Fuji gas by the platform key, L1 delivery gas by Ulak's relayer). **False for sellers**: createInvoice, cancelInvoice and withdraw are sent from the seller's wallet and cost L1 gas (the page shows "Gas on Ulak L1 … You need a little to send transactions"). The tagline sits under "Create an invoice". | `hooks/useL1Write.ts:46`; `SellerDashboard.tsx:138-141` (UF-8) |
| C-4 | "Only KYC-verified wallets can send transactions on Ulak L1." (T-035); "where only verified businesses can transact" (T-021) | **False as stated.** Sending L1 txs is gated by the txAllowList; KYC is a separate KycGate check inside InvoiceBook. The app itself shows the "Allowlisted · not KYC-verified" state and says such a wallet "can send transactions". Buyers need KYC but not the allowlist (they never send L1 txs). | `SellerDashboard.tsx:99-117,223`; `lib/data.ts:26-33`; README §11 "buyers need only KYC" (UF-7) |
| C-5 | "Four stops. Each one leaves a transaction you can open on an explorer." (T-033); "Each stop links to its transaction." (T-127) | **Partly false.** Signing is off-chain (no tx); the relay step shows "Delivered" with no link; only the C-Chain and Ulak L1 steps link; the L1 link opens the app's own `/l1/tx` page, not an explorer. | `Journey.tsx:31-60`; `ExplorerLink.tsx:8-20` (UF-9) |
| C-6 | "The payment moves from C-Chain to Ulak L1 through Avalanche's interchain messaging." (T-039) | **True**: UlakGateway emits a Teleporter `SendCrossChainMessage`; the UI waits for `messageReceived` on the L1. | `lib/bridge/decode.ts:11-27`; `teleporter.ts:48-70` |
| C-7 | "The invoice is marked paid, you withdraw on Ulak L1, and your accountant downloads a CSV." (T-041) | **True**: withdraw button, CSV export of all seller events. Cash-out to C-Chain does not exist (not claimed here). | `SellerDashboard.tsx:420-448`; `lib/csv.ts` |
| C-8 | "Every USDC on Ulak L1 is backed by USDC locked on C-Chain." (T-054) | **Derived, shown only when locked ≥ supply**; otherwise the shortfall sentence. The two numbers come from two chains read at different moments, via a cache for the L1 side; locked has no block number. Supply formula = genesis alloc + nativeMinter mints − balance(0x…dEaD) − balance(0x0100…0). **Verify live with `cast`.** | `proof.ts:25-31`; `useProofValues.ts:24-75`; `lib/data.ts:114-134` |
| C-9 | "Read live on Ulak L1, block #N" (T-061) | **Overstated**: reads go through `/api/l1` (10 s cache; up to 10 min stale while the node refuses), and the block number is a separate cached call. | `lib/clients.ts:17-22`; `server/l1-read.ts:27-38,181-193` (UF-10) |
| C-10 | "Each page reads the receipt straight from the public Ulak L1 RPC" (T-305); "The same receipt, straight from the public Ulak L1 RPC:" (T-334) | **T-305 overstated** (proxy + cache, see C-9). **T-334 true**: the curl targets `NEXT_PUBLIC_L1_RPC_URL` directly. | `L1Tx.tsx:36-37,50`; `lib/clients.ts:17-22` |
| C-11 | "Every Ulak L1 link in the app opens one, for example the last step of a paid invoice." (T-305) | **True for tx links** (`explorer.l1.tx` → `/l1/tx/…`); L1 addresses are text + copy (not links, so not contradicted). The example `/pay/1` shows no L1 tx link in a fresh browser (journey needs `?tx=` or localStorage). | `config/chains.ts:42-47`; `PayInvoice.tsx:220-226` (UF-28) |
| C-12 | "Ulak refuses payments from unverified wallets before any USDC moves." (T-104); "…until the seller is verified again." (T-106) | **True at submit time**: `/api/pay` returns 409 before broadcasting. If KYC changes between the check and delivery, the USDC is locked and the payment lands in the refund queue (comment at `server/pay.ts:85-87`). | `server/pay.ts:88-98` |
| C-13 | "The USDC is locked on C-Chain and the same amount is paid to the invoice on Ulak L1." (T-116) | **True for the happy path** (UlakMinter mints the same amount into InvoiceBook); on a race it goes to the refund queue instead. | `lib/bridge/oneway.ts:1-3`; `Outcome.tsx:53-58` |
| C-14 | "Valid for 60 minutes after you sign" (T-114) | **Approximately**: `validBefore = now + 3600` where `now` is taken before the wallet prompt, so it is 60 minutes from building, not from signing. | `PayInvoice.tsx:149`; `lib/pay.ts:17,167` (UF-27) |
| C-15 | "Keep this link as your receipt." (T-099, T-149) | **Weak**: the bare `/pay/N` link shows the invoice status only; the payment receipt with tx links needs the `?tx=` URL or the same browser's localStorage. No print style. | `useJourney.ts:21-35`; UF-15 |
| C-16 | "You can close this page and come back with the same link." (T-139) | **True if the URL with `?tx=` is kept** (written by `replaceState`) or the same browser is used. | `useJourney.ts:27-35` |
| C-17 | "Nothing was sent and nothing was charged." (T-125) | **True** for a rejected signature; also shown for a rejected network switch (wrong wording, still nothing charged). | `PayInvoice.tsx:163-164` (UF-4) |
| C-18 | "Queued: returns when the C-Chain exit opens." (T-146) | **Forward-looking, no code path today**: `InvoiceBook.refund` reverts `RefundBridgeUnavailable` on the Minter rail; refunds stay on the L1. Matches README §13. | `contracts/src/InvoiceBook.sol:346-349` |
| C-19 | "It is not on the Ulak L1 allowlist (role 0), so the chain refuses its transactions before they reach a block." (T-225) | **True per README §11/§13** (txAllowList refuses at the node); verified in the UI by "Send anyway" + raw RPC text. **Verify live.** | `WriteStatus.tsx:6-7,43-48` |
| C-20 | "The message reached Ulak L1 but did not execute. It can be retried there." (T-163) | **True** (Teleporter `retryMessageExecution`), but the UI gives the buyer no way or instruction to retry. | `Outcome.tsx:63-66`; README §13 |
| C-21 | "Your signature was not used; you can retry." (T-365) | **Not guaranteed**: any throw from `writeContract` maps here, including after broadcast. | `server/pay.ts:120-124` (UF-12) |
| C-22 | "KYC is approved manually by the Ulak operator (testnet)." (T-013) | **True** per README §13 (mocked KYC provider). | README §13 |
| C-23 | "B2B invoice collection on Avalanche. The buyer signs once; Ulak delivers the payment." (T-002) | **True in the happy path** (relayer + watchdog deliver; README §13). | |
| C-24 | "USDC invoices on Avalanche · Fuji testnet" (T-010) | **True.** | `config/chains.ts` |
| C-25 | "Optional, up to 31 bytes. It goes into the accountant's CSV." (T-234) | **True**: `MAX_REF_BYTES = 31`, CSV `ref` column. | `lib/ref.ts:4`; `lib/csv.ts:44` |
| C-26 | "Cancel invoice #N? The pay link stops working. This cannot be undone." (T-264) | **True**: status Cancelled → closed panel; `cancelInvoice` only from Open. | `InvoiceBook.sol:261-266`; `PayInvoice.tsx:227-229` |
| C-27 | "It opens only after you add Ulak L1 (chain 362699) in your Builder Console; otherwise it says "Chain Not Found"." (T-337) | **Per README §11 / chains.ts comment (checked 2026-12-04)**; external fact, verify live. | `config/chains.ts:25-35` |
| C-28 | Example receipt "Invoice #12 … 12.00 USDC … Paid" (T-022…T-031) | **Labelled "Example receipt"**, stamp `aria-hidden`; not real data. Fine as long as the caption stays visible. | `app/page.tsx:20-57` |
