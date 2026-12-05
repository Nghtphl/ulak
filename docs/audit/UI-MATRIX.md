# son_rotus · UI matrix (§7)

Run on 2026-12-05 (TRT 02:55–03:25). This is the test phase: defects are recorded here, not fixed.

## Setup

- **Builds under test.** Both are `next start` behind the record/replay RPC proxy `:8645`.
  - `:3100` is the baseline build.
  - `:3500` is the fix build, with F-001, F-002 and F-003 applied.
  - The responsive matrix ran on both builds. The preference, keyboard and link runs used `:3500` only, the current code.
- **Specs.** All are new files under `e2e/tests/`; no existing file was edited. Every test uses `test` from `../fixtures`, so the forbidden-host guard applies. No guard hits occurred.
  - `son-pages.ts`: the shared page list and DOM probes. It is not a spec.
  - `matrix.spec.ts`: tagged `@matrix`.
  - `prefs.spec.ts`, `a11y-keyboard.spec.ts`, `links.spec.ts`: untagged, so chromium only.
- **Evidence.** All evidence is under `e2e/scan-out/` (git-ignored):
  - `matrix-3100/`, `matrix-3500/`: one `{browser}-{page}-{width}.png` and `.json` per combination. At 320 px there is also a `-viewport.png`.
  - `prefs-3500/`, `kbd-3500/`, `links-3500/`.
  - Run logs: `run-*.log`. Playwright JSON results: `matrix-*/results-{browser}.json`.
- **Commands.** Prefix every run with `SON_BUILD=3500 E2E_BASE_URL=http://127.0.0.1:3500 E2E_WORKERS=3`, then:
  - matrix: `npx playwright test tests/matrix.spec.ts --project <chromium|webkit|firefox>`
  - preferences: `npx playwright test tests/prefs.spec.ts --project chromium`
  - slow 3G: run alone with `E2E_WORKERS=1`.
- **L1 load.** Proxy `/stats` after all runs: `l1 hit 861 / miss 159 / forwarded 159 / upstream429 0` and `fuji forwarded 652 / upstream429 0`. No `/api/l1` 429 was seen in any matrix test (the matrix JSON logs it per combination). The L1 miss count stayed at 159 from the first run onward, so the matrix added no load on the L1 node.
- **Page states.**
  - The 13 pages from the brief.
  - Two extra states: `/seller` and `/ops` with no wallet extension (`*-nowallet`).
  - The test wallet answers `eth_accounts`, the same as an extension that has already authorised the site. wagmi therefore reconnects, so the main state of `/seller` and `/ops` is "connected, no role" (`Not allowlisted` / `not an InvoiceBook operator`).

### Harness limitations (not product defects)

| # | What | Effect | Suggested action |
|---|---|---|---|
| H-1 | **Firefox does not start on this host.** Playwright's firefox-1572 (Firefox 159) exits at once with `Could not find profile folder.` This happens through Playwright, through the bare binary with an explicit `-profile`, with an alternate `TMPDIR` and `HOME`, and outside the sandbox. A one-time `npx playwright install --force firefox` did not help; one diagnostic launch was also made with the sandbox disabled, with the same result. | **0 of 90 firefox combinations ran.** All 78 firefox tests of the first `:3100` run failed in `browserType.launch` (`matrix-3100/run-firefox.log` was overwritten; `results-firefox.json` keeps the 78 failures). | Run the firefox project on another machine. |
| H-2 | **The replay proxy is stale for `latest` reads.** `rpc-proxy.mjs` caches `eth_call … "latest"` forever. | `/pay/4` shows "Invoice not found / There is no invoice with this number" on both builds, although invoice 4 was created and paid today (FINDINGS live tx #7–#11). The reserve values (6.019947 locked) are the pre-live numbers; `invariants-after-live.json` has 6.119947. `/pay/4` was accepted in either state. `pages.spec.ts` (`pay-4-unknown`) only passes because of this staleness. | Treat `latest`-tagged calls as uncacheable, or give them a TTL. Do not use the matrix numbers as chain truth. |
| H-3 | **A full-page screenshot drops the forced-colors emulation in headless Chromium 1255.** This happens when the page is taller than the viewport: `/`, `/l1/tx/<hash>`, `/pay/1`, `/seller` with wallet, `/nope`. Everything measured after such a capture reads the unforced palette, and the full-page PNG itself is unforced. | The first forced-colors runs reported 4–5 false failures. Fixed in the spec: measurements run first, then a viewport screenshot (`forced-colors-{page}-viewport.png`, forced), then the full-page PNG. The full-page PNG is unforced on those 5 pages. | Use only the `-viewport.png` files as forced-colors evidence. |

## 1. Responsive × browsers

Each combination is one main state × one width (320, 390, 768, 1024, 1440, 1920) × one browser. The checks:

- **Horizontal overflow:** `scrollWidth > clientWidth`, with the offending elements listed.
- **Clipped text:** text clipped by `overflow: hidden|clip`.
- **Ellipsis:** text cut with `text-overflow: ellipsis`.
- **Overlap:** the line boxes of text in different elements intersect by more than 4 px.
- **Errors:** `pageerror` and console errors. The browser's own "404" log line for the `/nope` document is excluded.
- **axe:** `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`.
- **Evidence:** a full-page screenshot.

### 1.1 Counts

| Build | Browser | Combinations (15 states × 6 widths) | Passed | Failed | Failed by check |
|---|---|---|---|---|---|
| :3500 (fix) | chromium | 90 | 89 | 1 | overflow 1 |
| :3500 (fix) | webkit | 90 | 89 | 1 | overflow 1 |
| :3500 (fix) | firefox | 90 | 0 | — | **not run (H-1)** |
| :3100 (baseline) | chromium | 90 | 77 | 13 | overflow 1, errors 12 (React #418) |
| :3100 (baseline) | webkit | 90 | 77 | 13 | overflow 1, errors 12 (React #418) |
| :3100 (baseline) | firefox | 78 (13-state list) | 0 | 78 | launch failure (H-1) |

The 210 screenshots and 210 JSON files per build are under `scan-out/matrix-3100/` and `scan-out/matrix-3500/`.

### 1.2 Per check (both builds, chromium + webkit, 360 combinations)

| Check | Result |
|---|---|
| Reached main state | 360 / 360. `/pay/4` shows the stale state described in H-2. |
| Horizontal overflow | **4 / 360 fail.** Each build and each browser fails at the same place: `/l1/tx/<hash>` at 320 px, 60 px overflow (UM-1). Every other page and width is 0. |
| Clipped text (overflow hidden) | 0 |
| Ellipsis truncation | 0 (no element uses `text-overflow: ellipsis`) |
| Overlapping text | 0. The first probe flagged "Send anyway" × helper text; that was a bounding-box false positive, and the per-line probe is clean. |
| Console / page errors | `:3100`: React #418 hydration error on `/seller` and `/ops` (with wallet) at all 6 widths in both browsers, 24 combinations (**confirms F-002**). `:3500`: 0, so **F-002 is fixed** for this path. `-nowallet` states had no error on either build. |
| axe WCAG 2.2 A/AA | **0 violations** in all 360 combinations |

## 2. Preferences (chromium, `:3500`, 15 states each)

### 2.1 Reduced motion: 15 / 15 pass

The probe looks for running `getAnimations()` entries longer than 10 ms, and for any element whose computed `animation-duration` or `transition-duration` is above 0.01 s. It checks at idle and again after hovering and focusing the first control.

- **Control run.** With `no-preference`, the same probe finds declared motion on 14 / 15 states (`/` 6 elements, `/seller` 7). So the probe works.
- **Reduced run.** With `reduce`, it finds 0 declared and 0 running on every state. `postmark.css:320-324` works.

Evidence: `prefs-3500/reduced-motion-*.json`.

### 2.2 Forced colors: 15 / 15 pass (after the H-3 fix)

- **Emulation confirmed** on every state: `matchMedia` is true, `body` is Canvas `#fff`, and links are LinkText.
- **Boundaries.** Every button and field has a visible 1 px border in a system colour. This includes the `border: 1px solid transparent` buttons:
  - `.btn-primary` ("Create an invoice", "Create invoice");
  - `.btn-ghost.copy` ("Copy hash", "Copy command", "Copy address");
  - "Disconnect".
  
  Forced colours paints their transparent borders, so they keep a boundary.
- **Focus.** Every Tab stop has a 3 px solid outline in a system colour.
- **One side effect (UM-10).** The same forcing paints the transparent 2 px `border-bottom` of every header nav link. So in forced colours, all nav links look underlined, and the "current page" marker can no longer be told apart (see `forced-colors-home-viewport.png`, `forced-colors-ops-viewport.png`).

Evidence: `prefs-3500/forced-colors-*-viewport.png` and `forced-colors-*.json`.

### 2.3 Zoom 200 % and 400 % (WCAG 1.4.10 reflow): 29 / 30 pass

- **200 %** (640×450 CSS px, DPR 2): 15 / 15 have no horizontal scroll.
- **400 %** (320×225 CSS px, DPR 4): 14 / 15. **`/l1/tx/<hash>` scrolls 60 px** (UM-1).
- No fixed or sticky element exists, so the header does not eat the 225 px viewport.

Evidence: `prefs-3500/zoom{200,400}-*.png|json`.

### 2.4 Slow 3G: 15 / 15 reach the main state, never blank

The CDP throttle was 400 ms latency and 51,200 B/s (≈ 400 kbps) down and up, at 390×844. The throttle is real: ready times are 8.7–12.1 s, against about 0.6–0.9 s unthrottled in the matrix.

| State | First text (ms) | First h1 (ms) | Main state (ms) | Loading states seen |
|---|---|---|---|---|
| `/` | 697 | 697 | 12,114 | "Reading…" (proof grid) |
| `/seller` (wallet) | 664 | 664 | 11,838 | "Loading your balance…", "Loading your invoices from Ulak L1…" |
| `/seller` (no wallet) | 670 | 670 | 670 | (server-rendered) |
| `/ops` (wallet) | 696 | 696 | 11,681 | "Loading your operator role…" |
| `/ops` (no wallet) | 670 | 670 | 670 | — |
| `/l1/tx` | 700 | 700 | 700 | — |
| `/l1/tx/<hash>` | 666 | 2,109 | 11,846 | "Loading…" (route), "Loading the receipt…" |
| `/pay/1` | 665 | 2,113 | 12,087 | "Loading…", "Loading the invoice from Ulak L1…" |
| `/pay/4` | 665 | 2,111 | 12,080 | same as `/pay/1` |
| `/pay/99` | 664 | 2,110 | 12,076 | same as `/pay/1` |
| `/pay/0` | 664 | 2,112 | 12,076 | same as `/pay/1` |
| `/pay/abc` | 664 | 2,112 | 8,771 | "Loading…" |
| `/pay/-1` | 696 | 2,139 | 8,812 | "Loading…" |
| `/pay/2^256` | 703 | 2,143 | 8,742 | "Loading…" |
| `/nope` | 701 | 701 | 701 | — |

- **No page was blank or stuck.** The header and footer are painted at about 0.7 s, and a loading line follows.
- **Weak spots:**
  - The reserves strip shows a bare "—" with no "Reading…" until its reads finish. This confirms inv-frontend U-079.
  - Malformed `/pay/<id>` values wait for the JS bundle before saying "not valid" (UM-6).

Evidence: `prefs-3500/slow3g-*.json` and timed screenshots `slow3g-{page}-{500,2000,5000,10000,20000}ms.png`, `-final.png`.

## 3. Keyboard and focus (chromium, `:3500`, 1440 and 390 px, 15 states)

| Check | Result |
|---|---|
| Focus order | Tab follows DOM order on every page: header (logo, Seller, Pay an invoice, How it works, wallet button on `/seller` and `/ops`), then main, then the reserves link, then the footer. This is consistent with the reading order in the screenshots; positions were not compared automatically. Every Tab stop has an accessible name. Shift+Tab from the end takes the same number of stops back to the first. Full per-page order: `INTERACTIONS.md`. |
| Visible focus indicator | 30 / 30 runs. Every stop has a 3 px solid outline (`postmark.css:15`, `:focus-visible`). |
| Focus not obscured (2.4.11) | 0 obscured (no sticky header) |
| Keyboard trap | none |
| Skip link | **absent on every page (30 / 30)**. The landmarks `header` / `nav[aria-label=Main]` / `main` / `footer` exist, so 2.4.1 can be met by ARIA11; see UM-3. |
| Target size 2.5.8 | 0 fails. Undersized targets pass by an exception: the footer links (≈ 100×21) and "How this is checked" (108×20) by spacing; "paid invoice" (68×19) and "Builder Hub explorer" (117×19) are inline. |
| Primary actions ≥ 44 px | `.btn-primary` is 50 px ("Create an invoice") and 45 px ("Create invoice"). **But "Connect wallet" is the only action on `/seller` and `/ops` without a wallet, and it is 38 px tall** ("Disconnect" is also 38 px) (UM-11). Copy buttons are 28 px tall, which is ≥ 24 but not a primary action. |
| Enter / Space activation | See below |

Enter / Space results (`kbd-3500/activation.json`):

- **Header "Seller":** Enter navigates.
- **Hero "Pay an invoice"** (`<a href="#pay" aria-expanded>`): Enter opens the form and focuses the input. Space does nothing (UM-5).
- **Lookup form with `INV-7`:** sets `aria-invalid=true` and shows "Enter an invoice number like 12, or paste the pay link your seller sent."
- **Header "Pay an invoice" on `/`:** focuses the input.
- **`/l1/tx`:**
  - `0x12` + Enter and "Open transaction" + Space both show "Enter a transaction hash: 0x followed by 64 hex characters."
  - The URL does not change.
  - Focus stays on the input.
- **Copy buttons:** "Copy hash", "Copy command" and "Copy address" each work with Enter and with Space. The clipboard holds the exact hash, curl command or address, and the label turns into "Copied".
- **"Try another invoice" → `/#pay`:** the form opens, but **focus is on `<body>`** (UM-4).
- **"Disconnect" (`/ops`):** the wallet disconnects, but **focus is on `<body>`** (UM-4).
- **`details`/`summary`:** none in any main state. They only appear inside `ErrorBox`.

## 4. Links (`:3500`, every href on the 13 main states)

Evidence: `links-3500/links-{raw,internal,external}.json`.

**Internal links.** There are 3 unique targets (`/`, `/seller`, `/pay/1`) and 3 fragments (`/#pay`, `/#how`, `/#proof`).

- All three targets return HTTP 200 and render a real page: no soft 404.
- Every fragment target exists and is visible.
- `/ops` is never linked for a visitor; that is by design, operator only.
- Soft 404s exist, but no link points at one: `/pay/99|0|abc|-1|2^256` answer **HTTP 200** with "Invoice not found" (confirms F-019 / UF-14). `/nope` answers a real 404 with Next's default page (F-019). `/l1/tx/0x12` also answers 200. Same on `:3100` and `:3500`; evidence: `links-3500/http-status-soft404.txt`.

**External links.** There are 4 unique URLs. Requests were spaced at least 1.1 s apart.

| URL | Text | target / rel | HTTP | Real data? |
|---|---|---|---|---|
| `https://testnet.snowtrace.io/address/0x16A5dB1B…cEA74` | UlakGateway on Snowtrace ↗ (`/`) | `_blank` / `noreferrer` | 403 to the automated request (Cloudflare) | yes: 4,772 bytes of code at that address on Fuji (via proxy) |
| `https://build.avax.network/explorer/fuji/362699/tx/0x84ed…2524` | Builder Hub explorer (`/l1/tx/<hash>`) | `_blank` / `noreferrer` | 200 | yes: receipt status 0x1 on Ulak L1 (via proxy). HTTP 200 alone proves nothing, because the explorer is an SPA. |
| `https://github.com/Nghtphl/ulak` | Source on GitHub (footer, every page) | none (same tab) | 200 | public repo |
| `https://testnet.snowtrace.io/` | C-Chain explorer (footer, every page) | none (same tab) | 403 (Cloudflare) | explorer home |

- Every `_blank` link has `noreferrer`, which implies `noopener`.
- The Snowtrace 403s come from bot protection, not broken links; a manual browser check is recommended.
- The footer opens external sites in the same tab, unlike the in-page explorer links (UM-8 d).

## 5. Copy at 320 px (screenshots read by hand)

I read the `matrix-3500/chromium-*-320.png` and `-viewport.png` screenshots, plus webkit `/seller`.

- No text is truncated with an ellipsis, and none is clipped by its box.
- The only text that overflows its box is on `/l1/tx/<hash>` (UM-1): the event `from 0x…` lines, the `dd` values and the message JSON run past the card and the viewport. On screen the hex strings are cut at the right edge.
- Wrapping is readable everywhere else. Awkward spots (UM-8):
  - `/` lead: "Avalanche C-" / "Chain" breaks at the hyphen.
  - `/seller`: the "Send anyway" helper text wraps around the 44 px button: "Sends the" beside it, the rest below.
  - `/seller` with wallet shows the short address twice (header and titlebar).
- Copy items already known elsewhere are not repeated here: "network fees paid by Ulak" (F-009) and "Your invoice number" (F-010).

## 6. Candidate findings

Severity scale as in FINDINGS.md. "Confirms" means an existing ID, not a new one.

| ID | Sev | Page | Browser / width | Symptom | Evidence | Likely cause |
|---|---|---|---|---|---|---|
| UM-1 | P1 (WCAG 1.4.10 AA) | `/l1/tx/<hash>` | chromium + webkit, both builds; 320 px and 400 % zoom (OK from 390 px) | The page scrolls sideways by 60 px. In the Events list, `from 0x<40 hex>` and the decoded `dd` values (addresses, bytes32, message JSON) run out of the card and the viewport; the hashes are cut at the right edge. | `scan-out/matrix-3500/chromium-l1tx-demo-320.png`, `…-320-viewport.png`, `webkit-l1tx-demo-320.png`, `prefs-3500/zoom400-l1tx-demo.png`, `matrix-3500/chromium-l1tx-demo-320.json` (offenders) | `components/L1Tx.tsx:125`: `<span className="sub mono">from {log.address}</span>` has no `overflow-wrap: anywhere`, so the `li`'s min-content width is the 42-character address. Also `styles/postmark.css:335-337`: `.events` is a grid, and `.events dl` uses `grid-template-columns: max-content 1fr`; the grid items keep `min-width: auto`, so the `1fr` column cannot shrink below its content. `.events dd` has `overflow-wrap: anywhere` (`:339`), but the track is already too wide. |
| UM-2 | — (confirms F-002) | `/seller`, `/ops` with a wallet extension | chromium + webkit, all widths, `:3100` | `pageerror: Minified React error #418` on every load. **Fixed on `:3500`** (0 errors in 180 combinations). | `scan-out/matrix-3100/{chromium,webkit}-{seller,ops}-*.json` | F-002 |
| UM-3 | P3 | every page | all | No skip link. The first Tab stop is the logo, and main content starts after 4–5 header stops. Landmarks exist (`header`, `nav[aria-label=Main]`, `main`, `footer`), so 2.4.1 is met through landmarks; keyboard-only users without AT still go through the header on every page. | `kbd-3500/kbd-*-1440.json` (`skipLink: false`) | `app/layout.tsx:21-31` has no skip link before `<SiteHeader>` |
| UM-4 | P2 (2.4.3 focus order) | `/pay/<bad or unknown id>` → "Try another invoice"; `/seller`, `/ops` → "Disconnect" | chromium 1440 | After activation, focus falls to `<body>`. On `/#pay` the form opens, but the input is not focused, so a keyboard user has to Tab from the top. After Disconnect the button unmounts and focus is lost. | `kbd-3500/activation.json` | `components/PayLookup.tsx:39`: on load with `#pay` it only calls `setOpen(true)`, not `openAndFocus`. `components/ConnectButton.tsx:40`: `disconnect()` with no focus target after the connected UI unmounts. |
| UM-5 | P3 | `/` hero "Pay an invoice" | chromium | A link with `aria-expanded` / `aria-controls` that works as a disclosure button: Enter opens it, Space does nothing, and a screen reader announces it as "link, collapsed". | `kbd-3500/activation.json` | `components/PayLookup.tsx:55-65` (`<a href="#pay">` with `preventDefault`, not a `<button>`) |
| UM-6 | P3 | `/pay/abc`, `/pay/-1`, `/pay/2^256`; also `/pay/<n>` | chromium, slow 3G | On slow 3G, a malformed id shows "Loading…" for about 2.1 s, and "This is not a valid invoice number" is only final after hydration, about 8.7 s. The verdict is a pure regex that the server could render. Valid ids also have no h1 until 2.1 s. | `prefs-3500/slow3g-pay-abc-*.png`, `slow3g-pay-abc.json` | `app/pay/[id]/page.tsx:8` (route-level `<Suspense>` "Loading…") + `components/PayInvoice.tsx:39` (regex runs in the client component) |
| UM-7 | P3 | `/pay/*`, `/seller` reserves strip | chromium, slow 3G | The strip shows a bare "—" for each value for about 10 s, with no "Reading…", unlike the landing proof grid (confirms inv-frontend U-079). | `prefs-3500/slow3g-pay-1-5000ms.png` | `components/proof/ReserveStrip.tsx:6` |
| UM-8 | P3 (copy / consistency) | several | 320 px / all | (a) `/` lead breaks "C-" / "Chain" at 320 px; a non-breaking hyphen (U+2011) would keep it together. (b) `/seller`: the "Send anyway" helper `<span>` wraps around the button. (c) Copy buttons' accessible names stutter: "Copy hash transaction hash", "Copy command RPC command". (d) The footer's external links open in the same tab, while in-page explorer links open a new one. (e) The paid receipt `/pay/1` still shows the pitch "You sign once. Ulak delivers the payment." | (a) `matrix-3500/chromium-home-320.png`; (b) `chromium-seller-320.png`; (c) `kbd-3500/kbd-l1tx-demo-1440.json`; (d) `links-3500/links-external.json`; (e) `chromium-pay-1-320.png` | (a) `app/page.tsx:15`; (b) `components/SellerDashboard.tsx:334-337`; (c) `components/CopyButton.tsx:11` + `components/L1Tx.tsx:152-153` (`label="Copy hash" what="transaction hash"`); (d) `components/site/SiteFooter.tsx:7-8`; (e) `components/PayInvoice.tsx:217` |
| UM-9 | — (confirms F-019 / UF-14) | `/pay/99\|0\|abc\|-1\|2^256`, `/l1/tx/0x12`, `/nope` | all | Unknown or malformed invoices and hashes answer HTTP 200 (soft 404). `/nope` is Next's default unstyled 404. | `links-3500/http-status-soft404.txt` (curl on both builds), `matrix-3500/*-nope-*.png` | F-019 |
| UM-10 | P3 | every page, header nav | chromium, forced colors | In forced-colors mode, all header nav links show the 2 px underline. The `aria-current` "this page" marker disappears (on `/` nothing is current, yet all three links are underlined). | `prefs-3500/forced-colors-home-viewport.png`, `forced-colors-ops-viewport.png` | `styles/postmark.css:207-208`: `border-bottom: 2px solid transparent` + `[aria-current=page] { border-bottom-color }`; forced colours repaints the transparent border. Fix direction: `@media (forced-colors: active)` with `border-bottom-color: Canvas` for non-current links. |
| UM-11 | P3 (§7: main actions ≥ 44 px) | `/seller`, `/ops` without a wallet | chromium 1440 / 390 | "Connect wallet" is the only action on the page, and it is 120×38 px. "Disconnect" is 96×38 px. Both pass WCAG 2.5.8 (≥ 24) but miss the project's 44 px bar for main actions. | `kbd-3500/kbd-seller-nowallet-1440.json`, `kbd-ops-nowallet-390.json` | `styles/postmark.css:210` `.site .connect .btn { min-height: 38px }` (header connect / disconnect buttons, `components/ConnectButton.tsx:40,75`) |

Not findings:

- axe found 0 violations in 360 combinations.
- Reduced motion is honoured everywhere.
- Every focus indicator is visible, also in forced colours.
- No keyboard trap was found.
- Target sizes pass.
- Zoom 200 % passes everywhere.
- No broken internal link was found.
- Explorer links point to real on-chain data.

## 7. Open items

- **Firefox column (H-1):** needs a host where Firefox starts.
- **`/pay/4` real state (H-2):** the brief's "paid, created today" state was **never rendered** in this run. Re-check once the proxy stops caching `latest`. With the live proxy it should show "Paid".
- **States beyond the main ones** (the pay panel with a connected buyer, journey, outcome, `/seller` with invoices): not covered here. They need the §7 "page × state" 390/1440 pass.
