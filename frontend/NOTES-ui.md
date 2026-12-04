# UI notes (feat/ui-postmark)

Logic-layer changes the Postmark UI needs but that this branch did **not** make (the logic layer
belongs to the one-way-bridge work). Format: file, change needed, why.

## Needed changes in the logic layer

| File | Change needed | Why |
| --- | --- | --- |
| `src/lib/bridge/index.ts`, new adapter in `src/lib/bridge/` | A `oneway` adapter for UlakGateway (C-Chain lock + Teleporter) → UlakMinter → InvoiceBook. Today `oneway` reuses the ICTT adapter. It must still give: the C-Chain tx hash from `submit`, the Teleporter message id from `messageIdFromReceipt`, and an `L1Outcome` from `findOutcome`. | The view (`components/receipt/journeySteps.ts`, `Journey.tsx`) only reads `JourneyState` (`stage`, `txHash`, `messageId`, `outcome`). It is ready for one-way as long as the adapter fills those. The step labels already match one-way: Signed → Submitted on C-Chain → Relaying to Ulak (Avalanche ICM) → Recorded on Ulak. |
| `src/lib/bridge/decode.ts` | For one-way, decide what replaces ICTT `CallFailed` (`kind: "treasury"`). | `Outcome.tsx` shows the treasury case and converts `amount` with `NATIVE_PER_USDC6`, assuming the ICTT 18-decimal native amount. Check this when the one-way decode exists. |
| `src/lib/journey.ts` → `describe()` | Remove or reword the `refundsDeliverable` sentence "will be sent back to your C-Chain address". | The UI no longer renders `describe()` (outcome copy is per `outcome.kind` in `Outcome.tsx`), but the text is wrong for one-way and `.env.example` defaults to `ictt`. |
| `src/config/env.ts`, `src/config/contracts.ts`, `src/abi/` | Add the UlakGateway address and ABI (`totalLockedUsdc6`), the treasury address, and whatever gives the L1 supply (minted + the unbacked genesis remainder). New `NEXT_PUBLIC_*` vars go into `.env.example` with dummy values (AGENTS rule 8). | `ProofGrid` / `ReserveStrip` take `ProofValues` as props. Today every page passes `PROOF_NOT_CONNECTED` (shows "—" and the reason). After the merge, build `ProofValues` from those reads and replace `PROOF_NOT_CONNECTED` in `app/page.tsx`, `app/seller/page.tsx` and `app/pay/[id]/page.tsx`. The sentence is derived by `proofSentence()`; it never claims full backing while locked < supply. |
| `src/components/PayInvoice.tsx` → `signAndPay` (call site only) | When `lib/pay.ts` gets the one-way nonce (`feat/one-way-bridge` added `Ulak.Pay.oneway.v1` test vectors in `e0c131a`), update the `payNonce({...})` arguments here; the rest of the signing flow is unchanged. | This branch kept the ICTT nonce arguments exactly as they were on `main`. |
| `src/components/PayInvoice.tsx` (`buildAuthorization` `payRouter` argument) and `src/components/form/SigningSummary.tsx` ("To: PayRouter") | If one-way changes the contract that receives the USDC authorization, change both. | The summary must name the real recipient of what the buyer signs. |
| `src/config/env.ts` (`BridgeMode`) | Optionally set `.env.example` to `NEXT_PUBLIC_BRIDGE_MODE=oneway`. | We switched to the one-way bridge. |

## Decisions in the view (no logic changed)

- **Unverified buyer:** `/api/pay` refuses with 409 `buyer_not_verified` before any USDC moves, so the pay button is disabled with that reason. The spec's "Pay anyway" is **not** shown, because it would only produce a refused request. If the API ever forwards such payments, add it back.
- **Refund copy:** everywhere "Queued: returns when the C-Chain exit opens." (`REFUND_QUEUED_TEXT` in `components/receipt/Outcome.tsx`). No "Refunded", no "Withdraw to C-Chain". The seller's withdraw success says "Paid out on Ulak L1."
- **/ops:** operators only (`InvoiceBook.isOperator`), read only, no "Send refund". Rows with `done === true` were really sent earlier, so they keep "Sent from Ulak · awaiting relay to C-Chain" instead of "Queued". With the one-way bridge no row should become `done`.
- **Failure placement on the receipt:** the reducer does not record where a failure happened, so `PayInvoice` keeps `failedAt` (signing vs submission). Failures after the C-Chain receipt are placed from `txHash`.
- **"Pay the remaining X"** resets the journey and signs `remaining` at once (one action). It skips the UI's Fuji balance pre-check; a short balance then fails at the API and shows the error outcome.
- **"Still relaying"** appears after 60 s in the relaying step (view timer); the state machine's own timeout (10 min) still drives "timeout".
- **Amounts** display with at least two decimals (`components/format.ts`); parsing and CSV still use `lib/amount.ts`.
- **/preview** is a development-only gallery of all states with placeholder hashes (`0x00…01`) and an "Example data" banner. Production builds return 404.

## Known limitation (predates this branch)

Per `src/config/chains.ts`, Ulak L1 explorer links (Builder Hub, chain 362699) show "Chain Not Found" to visitors who have not added the L1 in Builder Console. Jurors will click them: the chain should be listed, or another explorer configured.

## Not tested

Real wallet signing and real RPC data (no contract addresses in this build, so `/seller`, `/pay/[id]` and `/ops` show "Not deployed yet"); Safari `-webkit-mask` (present in the built CSS); Firefox; screen reader pass. Page crossfade uses React `<ViewTransition>` (Next 16 docs: no config needed; Chromium 125+).
