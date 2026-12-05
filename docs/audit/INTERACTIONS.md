# son_rotus · Interactions (§7)

These are the interactive elements of every page in its main state. The data comes from chromium against the `:3500` fix build at 1440 and 390 px. Source: `e2e/tests/a11y-keyboard.spec.ts`. Evidence: `e2e/scan-out/kbd-3500/kbd-{page}-{1440,390}.json` and `activation.json`. The page states are the ones in UI-MATRIX.md. The test wallet is installed, so `/seller` and `/ops` show "connected, no role"; the `-nowallet` rows are a visitor without an extension.

Columns:

- **Role / Accessible name:** from Playwright's ARIA snapshot of the focused element.
- **Tab order:** the position in the Tab sequence. "no (disabled)" means the element is disabled and skipped.
- **Focus indicator:** the computed style while focused, compared with unfocused.
- **Size:** the bounding box in CSS px.
- **2.5.8:** the WCAG 2.2 target-size result, including the spacing exception (24 px circle) and the inline exception.
- **Disabled (reason):** the text of the element's `aria-describedby` reason, from `Button`.

Keyboard summary for all pages:

- Every enabled element is reachable with Tab, in DOM order. That order is consistent with the reading order in the screenshots; positions were not compared automatically.
- No element is skipped or trapped.
- Shift+Tab from the end takes the same number of stops back to the first.
- The header "Connect wallet" / "Disconnect" buttons are 38 px tall. On `/seller` and `/ops` without a wallet, "Connect wallet" is the page's only action (UM-11).
- No page has a skip link (UM-3).
- Every Tab stop shows a 3 px solid outline (`postmark.css:15`), also in forced colours.

## Activation (Enter / Space) and focus afterwards

| Page | Control | Key | Result | Focus after |
|---|---|---|---|---|
| any | header "Seller" link | Enter | navigates to `/seller` | link "Seller" |
| `/` | hero "Pay an invoice" (`a#cta-pay`, `aria-expanded`) | Space | nothing, which is normal for a link (UM-5) | same link |
| `/` | hero "Pay an invoice" | Enter | opens the pay form | `input#inv-input` |
| `/` | pay lookup input + Enter, value `INV-7` | Enter | `aria-invalid=true`, polite message "Enter an invoice number like 12, or paste the pay link your seller sent."; the URL stays `/` | input |
| `/` | header "Pay an invoice" (on the landing) | Enter | opens the form (custom event) | `input#inv-input` |
| `/l1/tx` | hash input, value `0x12` | Enter | `aria-invalid=true`, "Enter a transaction hash: 0x followed by 64 hex characters." | input |
| `/l1/tx` | "Open transaction", value `nothex` | Space | same message, no navigation | input |
| `/l1/tx/<hash>` | "Copy hash" (name "Copy hash transaction hash") | Enter, Space | the clipboard holds the 66-character tx hash; the label says "Copied" for 1.5 s (`aria-live=polite`) | the button |
| `/l1/tx/<hash>` | "Copy command" (name "Copy command RPC command") | Enter, Space | the clipboard holds the `curl … eth_getTransactionReceipt …` command | the button |
| `/pay/1` | "Copy" (name "Copy address") | Enter, Space | the clipboard holds the seller address `0x403a…39Da` | the button |
| `/pay/abc` (any not-found) | "Try another invoice" → `/#pay` | Enter | navigates and the form is open | **`<body>`** (UM-4) |
| `/ops` | "Disconnect" | Enter | disconnects; the header shows "Connect wallet" | **`<body>`** (UM-4) |
| all | `details > summary` | — | none in any main state (only inside `ErrorBox`) | — |

Not activated, because they are unsafe or would send a transaction:

- "Send anyway" on `/seller`: sends an L1 transaction.
- "Create invoice" and "Withdraw": disabled in this state.
- "Connect wallet": not activated in the `-nowallet` states; there is no extension there.

## Elements per page

### home (`/`)

| # | Role | Accessible name | Tab order | Focus indicator | Size 1440 | Size 390 | 2.5.8 | Disabled (reason) |
|---|---|---|---|---|---|---|---|---|
| 1 | link | Ulak | 1 | outline solid 3px | 52×34 | 52×34 | ≥24 | no |
| 2 | link | Seller | 2 | outline solid 3px | 38×36 | 38×36 | ≥24 | no |
| 3 | link | Pay an invoice | 3 | outline solid 3px | 93×36 | 93×36 | ≥24 | no |
| 4 | link | How it works | 4 | outline solid 3px | 85×36 | 85×36 | ≥24 | no |
| 5 | link | Create an invoice | 5 | outline solid 3px | 163×50 | 350×50 | ≥24 · primary ≥44: yes | no |
| 6 | link | Pay an invoice | 6 | outline solid 3px | 143×50 | 350×50 | ≥24 | no |
| 7 | link | UlakGateway on Snowtrace ↗ | 7 | outline solid 3px | 169×20 | 169×20 | spacing exception | no |
| 8 | link | Source on GitHub | 8 | outline solid 3px | 103×21 | 103×21 | spacing exception | no |
| 9 | link | C-Chain explorer | 9 | outline solid 3px | 98×21 | 98×21 | spacing exception | no |

### seller (`/seller`)

| # | Role | Accessible name | Tab order | Focus indicator | Size 1440 | Size 390 | 2.5.8 | Disabled (reason) |
|---|---|---|---|---|---|---|---|---|
| 1 | link | Ulak | 1 | outline solid 3px | 52×34 | 52×34 | ≥24 | no |
| 2 | link | Seller | 2 | outline solid 3px | 38×36 | 38×36 | ≥24 | no |
| 3 | link | Pay an invoice | 3 | outline solid 3px | 93×36 | 93×36 | ≥24 | no |
| 4 | link | How it works | 4 | outline solid 3px | 85×36 | 85×36 | ≥24 | no |
| 5 | button | Disconnect | 5 | outline solid 3px | 96×38 | 96×38 | ≥24 | no |
| 6 | button | Send anyway | 6 | outline solid 3px | 121×44 | 121×44 | ≥24 | no |
| 7 | textbox | Amount USDC | 7 | outline solid 3px | 286×47 | 308×47 | ≥24 | no |
| 8 | textbox | Your invoice number | 8 | outline solid 3px | 372×44 | 308×44 | ≥24 | no |
| 9 | button | Create invoice | no (disabled) | - | 220×45 | 308×45 | ≥24 · primary ≥44: yes | yes: Locked: this wallet is not on the Ulak allowlist, so the chain will refuse its transactions. |
| 10 | button | Withdraw | no (disabled) | - | 298×45 | 308×45 | ≥24 | yes: Nothing to withdraw yet. Paid invoices add to this balance. |
| 11 | link | How this is checked | 9 | outline solid 3px | 108×20 | 108×20 | spacing exception | no |
| 12 | link | Source on GitHub | 10 | outline solid 3px | 103×21 | 103×21 | spacing exception | no |
| 13 | link | C-Chain explorer | 11 | outline solid 3px | 98×21 | 98×21 | spacing exception | no |

### seller-nowallet (`/seller`)

| # | Role | Accessible name | Tab order | Focus indicator | Size 1440 | Size 390 | 2.5.8 | Disabled (reason) |
|---|---|---|---|---|---|---|---|---|
| 1 | link | Ulak | 1 | outline solid 3px | 52×34 | 52×34 | ≥24 | no |
| 2 | link | Seller | 2 | outline solid 3px | 38×36 | 38×36 | ≥24 | no |
| 3 | link | Pay an invoice | 3 | outline solid 3px | 93×36 | 93×36 | ≥24 | no |
| 4 | link | How it works | 4 | outline solid 3px | 85×36 | 85×36 | ≥24 | no |
| 5 | button | Connect wallet | 5 | outline solid 3px | 120×38 | 120×38 | ≥24 | no |
| 6 | link | How this is checked | 6 | outline solid 3px | 108×20 | 108×20 | spacing exception | no |
| 7 | link | Source on GitHub | 7 | outline solid 3px | 103×21 | 103×21 | spacing exception | no |
| 8 | link | C-Chain explorer | 8 | outline solid 3px | 98×21 | 98×21 | spacing exception | no |

### ops (`/ops`)

| # | Role | Accessible name | Tab order | Focus indicator | Size 1440 | Size 390 | 2.5.8 | Disabled (reason) |
|---|---|---|---|---|---|---|---|---|
| 1 | link | Ulak | 1 | outline solid 3px | 52×34 | 52×34 | ≥24 | no |
| 2 | link | Seller | 2 | outline solid 3px | 38×36 | 38×36 | ≥24 | no |
| 3 | link | Pay an invoice | 3 | outline solid 3px | 93×36 | 93×36 | ≥24 | no |
| 4 | link | How it works | 4 | outline solid 3px | 85×36 | 85×36 | ≥24 | no |
| 5 | button | Disconnect | 5 | outline solid 3px | 96×38 | 96×38 | ≥24 | no |
| 6 | link | Source on GitHub | 6 | outline solid 3px | 103×21 | 103×21 | spacing exception | no |
| 7 | link | C-Chain explorer | 7 | outline solid 3px | 98×21 | 98×21 | spacing exception | no |

### ops-nowallet (`/ops`)

| # | Role | Accessible name | Tab order | Focus indicator | Size 1440 | Size 390 | 2.5.8 | Disabled (reason) |
|---|---|---|---|---|---|---|---|---|
| 1 | link | Ulak | 1 | outline solid 3px | 52×34 | 52×34 | ≥24 | no |
| 2 | link | Seller | 2 | outline solid 3px | 38×36 | 38×36 | ≥24 | no |
| 3 | link | Pay an invoice | 3 | outline solid 3px | 93×36 | 93×36 | ≥24 | no |
| 4 | link | How it works | 4 | outline solid 3px | 85×36 | 85×36 | ≥24 | no |
| 5 | button | Connect wallet | 5 | outline solid 3px | 120×38 | 120×38 | ≥24 | no |
| 6 | link | Source on GitHub | 6 | outline solid 3px | 103×21 | 103×21 | spacing exception | no |
| 7 | link | C-Chain explorer | 7 | outline solid 3px | 98×21 | 98×21 | spacing exception | no |

### l1tx-lookup (`/l1/tx`)

| # | Role | Accessible name | Tab order | Focus indicator | Size 1440 | Size 390 | 2.5.8 | Disabled (reason) |
|---|---|---|---|---|---|---|---|---|
| 1 | link | Ulak | 1 | outline solid 3px | 52×34 | 52×34 | ≥24 | no |
| 2 | link | Seller | 2 | outline solid 3px | 38×36 | 38×36 | ≥24 | no |
| 3 | link | Pay an invoice | 3 | outline solid 3px | 93×36 | 93×36 | ≥24 | no |
| 4 | link | How it works | 4 | outline solid 3px | 85×36 | 85×36 | ≥24 | no |
| 5 | link | paid invoice | 5 | outline solid 3px | 68×19 | 68×19 | inline exception | no |
| 6 | textbox | Transaction hash on Ulak L1 | 6 | outline solid 3px | 316×46 | 358×46 | ≥24 | no |
| 7 | button | Open transaction | 7 | outline solid 3px | 156×46 | 358×45 | ≥24 | no |
| 8 | link | Source on GitHub | 8 | outline solid 3px | 103×21 | 103×21 | spacing exception | no |
| 9 | link | C-Chain explorer | 9 | outline solid 3px | 98×21 | 98×21 | spacing exception | no |

### l1tx-demo (`/l1/tx/0x84ed5f1e5e7b8641a90777f97613db3e24e5089bae9933ca3f8a90928e2b2524`)

| # | Role | Accessible name | Tab order | Focus indicator | Size 1440 | Size 390 | 2.5.8 | Disabled (reason) |
|---|---|---|---|---|---|---|---|---|
| 1 | link | Ulak | 1 | outline solid 3px | 52×34 | 52×34 | ≥24 | no |
| 2 | link | Seller | 2 | outline solid 3px | 38×36 | 38×36 | ≥24 | no |
| 3 | link | Pay an invoice | 3 | outline solid 3px | 93×36 | 93×36 | ≥24 | no |
| 4 | link | How it works | 4 | outline solid 3px | 85×36 | 85×36 | ≥24 | no |
| 5 | button | Copy hash transaction hash | 5 | outline solid 3px | 72×28 | 72×28 | ≥24 | no |
| 6 | button | Copy command RPC command | 6 | outline solid 3px | 100×28 | 100×28 | ≥24 | no |
| 7 | link | Builder Hub explorer | 7 | outline solid 3px | 117×19 | 117×19 | inline exception | no |
| 8 | link | Source on GitHub | 8 | outline solid 3px | 103×21 | 103×21 | spacing exception | no |
| 9 | link | C-Chain explorer | 9 | outline solid 3px | 98×21 | 98×21 | spacing exception | no |

### pay-1 (`/pay/1`)

| # | Role | Accessible name | Tab order | Focus indicator | Size 1440 | Size 390 | 2.5.8 | Disabled (reason) |
|---|---|---|---|---|---|---|---|---|
| 1 | link | Ulak | 1 | outline solid 3px | 52×34 | 52×34 | ≥24 | no |
| 2 | link | Seller | 2 | outline solid 3px | 38×36 | 38×36 | ≥24 | no |
| 3 | link | Pay an invoice | 3 | outline solid 3px | 93×36 | 93×36 | ≥24 | no |
| 4 | link | How it works | 4 | outline solid 3px | 85×36 | 85×36 | ≥24 | no |
| 5 | button | Copy address | 5 | outline solid 3px | 43×28 | 43×28 | ≥24 | no |
| 6 | link | How this is checked | 6 | outline solid 3px | 108×20 | 108×20 | spacing exception | no |
| 7 | link | Source on GitHub | 7 | outline solid 3px | 103×21 | 103×21 | spacing exception | no |
| 8 | link | C-Chain explorer | 8 | outline solid 3px | 98×21 | 98×21 | spacing exception | no |

### pay-4 (`/pay/4`)

| # | Role | Accessible name | Tab order | Focus indicator | Size 1440 | Size 390 | 2.5.8 | Disabled (reason) |
|---|---|---|---|---|---|---|---|---|
| 1 | link | Ulak | 1 | outline solid 3px | 52×34 | 52×34 | ≥24 | no |
| 2 | link | Seller | 2 | outline solid 3px | 38×36 | 38×36 | ≥24 | no |
| 3 | link | Pay an invoice | 3 | outline solid 3px | 93×36 | 93×36 | ≥24 | no |
| 4 | link | How it works | 4 | outline solid 3px | 85×36 | 85×36 | ≥24 | no |
| 5 | link | Try another invoice | 5 | outline solid 3px | 169×45 | 169×45 | ≥24 | no |
| 6 | link | How this is checked | 6 | outline solid 3px | 108×20 | 108×20 | spacing exception | no |
| 7 | link | Source on GitHub | 7 | outline solid 3px | 103×21 | 103×21 | spacing exception | no |
| 8 | link | C-Chain explorer | 8 | outline solid 3px | 98×21 | 98×21 | spacing exception | no |

### pay-99 (`/pay/99`)

| # | Role | Accessible name | Tab order | Focus indicator | Size 1440 | Size 390 | 2.5.8 | Disabled (reason) |
|---|---|---|---|---|---|---|---|---|
| 1 | link | Ulak | 1 | outline solid 3px | 52×34 | 52×34 | ≥24 | no |
| 2 | link | Seller | 2 | outline solid 3px | 38×36 | 38×36 | ≥24 | no |
| 3 | link | Pay an invoice | 3 | outline solid 3px | 93×36 | 93×36 | ≥24 | no |
| 4 | link | How it works | 4 | outline solid 3px | 85×36 | 85×36 | ≥24 | no |
| 5 | link | Try another invoice | 5 | outline solid 3px | 169×45 | 169×45 | ≥24 | no |
| 6 | link | How this is checked | 6 | outline solid 3px | 108×20 | 108×20 | spacing exception | no |
| 7 | link | Source on GitHub | 7 | outline solid 3px | 103×21 | 103×21 | spacing exception | no |
| 8 | link | C-Chain explorer | 8 | outline solid 3px | 98×21 | 98×21 | spacing exception | no |

### pay-0 (`/pay/0`)

| # | Role | Accessible name | Tab order | Focus indicator | Size 1440 | Size 390 | 2.5.8 | Disabled (reason) |
|---|---|---|---|---|---|---|---|---|
| 1 | link | Ulak | 1 | outline solid 3px | 52×34 | 52×34 | ≥24 | no |
| 2 | link | Seller | 2 | outline solid 3px | 38×36 | 38×36 | ≥24 | no |
| 3 | link | Pay an invoice | 3 | outline solid 3px | 93×36 | 93×36 | ≥24 | no |
| 4 | link | How it works | 4 | outline solid 3px | 85×36 | 85×36 | ≥24 | no |
| 5 | link | Try another invoice | 5 | outline solid 3px | 169×45 | 169×45 | ≥24 | no |
| 6 | link | How this is checked | 6 | outline solid 3px | 108×20 | 108×20 | spacing exception | no |
| 7 | link | Source on GitHub | 7 | outline solid 3px | 103×21 | 103×21 | spacing exception | no |
| 8 | link | C-Chain explorer | 8 | outline solid 3px | 98×21 | 98×21 | spacing exception | no |

### pay-abc (`/pay/abc`)

| # | Role | Accessible name | Tab order | Focus indicator | Size 1440 | Size 390 | 2.5.8 | Disabled (reason) |
|---|---|---|---|---|---|---|---|---|
| 1 | link | Ulak | 1 | outline solid 3px | 52×34 | 52×34 | ≥24 | no |
| 2 | link | Seller | 2 | outline solid 3px | 38×36 | 38×36 | ≥24 | no |
| 3 | link | Pay an invoice | 3 | outline solid 3px | 93×36 | 93×36 | ≥24 | no |
| 4 | link | How it works | 4 | outline solid 3px | 85×36 | 85×36 | ≥24 | no |
| 5 | link | Try another invoice | 5 | outline solid 3px | 169×45 | 169×45 | ≥24 | no |
| 6 | link | How this is checked | 6 | outline solid 3px | 108×20 | 108×20 | spacing exception | no |
| 7 | link | Source on GitHub | 7 | outline solid 3px | 103×21 | 103×21 | spacing exception | no |
| 8 | link | C-Chain explorer | 8 | outline solid 3px | 98×21 | 98×21 | spacing exception | no |

### pay-neg1 (`/pay/-1`)

| # | Role | Accessible name | Tab order | Focus indicator | Size 1440 | Size 390 | 2.5.8 | Disabled (reason) |
|---|---|---|---|---|---|---|---|---|
| 1 | link | Ulak | 1 | outline solid 3px | 52×34 | 52×34 | ≥24 | no |
| 2 | link | Seller | 2 | outline solid 3px | 38×36 | 38×36 | ≥24 | no |
| 3 | link | Pay an invoice | 3 | outline solid 3px | 93×36 | 93×36 | ≥24 | no |
| 4 | link | How it works | 4 | outline solid 3px | 85×36 | 85×36 | ≥24 | no |
| 5 | link | Try another invoice | 5 | outline solid 3px | 169×45 | 169×45 | ≥24 | no |
| 6 | link | How this is checked | 6 | outline solid 3px | 108×20 | 108×20 | spacing exception | no |
| 7 | link | Source on GitHub | 7 | outline solid 3px | 103×21 | 103×21 | spacing exception | no |
| 8 | link | C-Chain explorer | 8 | outline solid 3px | 98×21 | 98×21 | spacing exception | no |

### pay-2pow256 (`/pay/115792089237316195423570985008687907853269984665640564039457584007913129639936`)

| # | Role | Accessible name | Tab order | Focus indicator | Size 1440 | Size 390 | 2.5.8 | Disabled (reason) |
|---|---|---|---|---|---|---|---|---|
| 1 | link | Ulak | 1 | outline solid 3px | 52×34 | 52×34 | ≥24 | no |
| 2 | link | Seller | 2 | outline solid 3px | 38×36 | 38×36 | ≥24 | no |
| 3 | link | Pay an invoice | 3 | outline solid 3px | 93×36 | 93×36 | ≥24 | no |
| 4 | link | How it works | 4 | outline solid 3px | 85×36 | 85×36 | ≥24 | no |
| 5 | link | Try another invoice | 5 | outline solid 3px | 169×45 | 169×45 | ≥24 | no |
| 6 | link | How this is checked | 6 | outline solid 3px | 108×20 | 108×20 | spacing exception | no |
| 7 | link | Source on GitHub | 7 | outline solid 3px | 103×21 | 103×21 | spacing exception | no |
| 8 | link | C-Chain explorer | 8 | outline solid 3px | 98×21 | 98×21 | spacing exception | no |

### nope (`/nope`)

| # | Role | Accessible name | Tab order | Focus indicator | Size 1440 | Size 390 | 2.5.8 | Disabled (reason) |
|---|---|---|---|---|---|---|---|---|
| 1 | link | Ulak | 1 | outline solid 3px | 52×34 | 52×34 | ≥24 | no |
| 2 | link | Seller | 2 | outline solid 3px | 38×36 | 38×36 | ≥24 | no |
| 3 | link | Pay an invoice | 3 | outline solid 3px | 93×36 | 93×36 | ≥24 | no |
| 4 | link | How it works | 4 | outline solid 3px | 85×36 | 85×36 | ≥24 | no |
| 5 | link | Source on GitHub | 5 | outline solid 3px | 103×21 | 103×21 | spacing exception | no |
| 6 | link | C-Chain explorer | 6 | outline solid 3px | 98×21 | 98×21 | spacing exception | no |

### Elements that appear only after an interaction (not in the tables above)

- **`/` pay lookup form** (shown after "Pay an invoice"):
  - `input#inv-input`, labelled, with `aria-invalid` and a polite error.
  - Button "Open invoice".
  - Before opening, both sit inside a `hidden` form: not focusable, 0×0. Without JavaScript the form never opens (inv-frontend U-026).
- **States not covered here** (pay panel with a connected buyer, journey and outcome buttons, seller ledger rows, operator refund queue): see inv-frontend E-* and the §7 page × state pass.
