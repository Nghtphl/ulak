# Contract inventory and manual review (son_rotus, Phase 1)

Scope: `contracts/src` at worktree branch `son-rotus`. Deployed: `UlakGateway` (Fuji), `UlakMinter`, `InvoiceBook` (`Rail.Minter`), `KycGate` (Ulak L1). `PayRouter` (ICTT) is not deployed and is listed briefly.

Method: source reading only. No forge build, test or coverage was run because another process holds the build dir. "NO TEST" means that no test in `contracts/test` asserts the item, found by grepping test names and selectors. It does not mean that a coverage tool reported the line as uncovered. README:370 claims 100% line, branch and function coverage of `src/`; this review did not verify that claim.

Teleporter semantics are taken from the vendored `lib/icm-contracts` (tag v1.0.9). The deployed Fuji and L1 TeleporterMessenger are assumed to be the same version. `test_FujiTeleporterIsV1InRegistry` checks only that Fuji has code. Circle FiatToken (USDC) source is **not vendored**: only `src/interfaces/IFiatTokenV2.sol` and `test/mocks/MockFiatTokenEip3009.sol` are present. Statements about blacklist and pause are therefore marked "needs test".

---

## 1. Inventory

Who may call: `owner` = Ownable2Step owner. `TM` = the TeleporterMessenger on that chain. `any` = permissionless.

### UlakGateway (Fuji) — `contracts/src/UlakGateway.sol`

| ID | Kind | Signature / item | Who | Changes | Tests |
|---|---|---|---|---|---|
| C-001 | revert path | `constructor(owner, usdc, teleporter, l1Id, minter, book, gas)`: `InvalidConfig` on any zero, `InvalidGasLimit` if gas < 260,000 (L112-122) | deployer | immutables, `requiredGasLimit` | `test_Constructor_RejectsZeroAndLowGas` |
| C-002 | function (view) | `payNonce(uint256,address,uint256,bytes32)` (L127-145) | any | none | `test_PayNonce_BindsDestinations`, `test_Pay_NonceBindsEveryField` |
| C-003 | function | `pay(invoiceId,seller,salt,from,value,validAfter,validBefore,nonce,signature)` nonReentrant (L154-188) | any (normally the platform key) | `totalPaidUsdc6 += value`, pulls USDC via EIP-3009, sends a Teleporter message | `test_Pay_LocksUsdcAndSendsTeleporterMessage`, `test_Pay_SameInvoiceTwiceWithDifferentSalts`, OneWayIntegration `test_E2E_*` |
| C-004 | revert path | `BelowMinimumPayment` (value < 10,000) (L165) | — | — | `test_Pay_RejectsBelowMinimum` |
| C-005 | revert path | `InvoiceNonceMismatch` (L166) | — | — | `test_Pay_NonceBindsEveryField` |
| C-006 | revert path (USDC) | expired (`now >= validBefore`) | — | — | `test_Pay_RejectsExpired` |
| C-007 | revert path (USDC) | not yet valid (`now <= validAfter`) | — | — | **NO TEST on gateway** (PayRouter only: `test_Fork_RevertWhen_ValidAfterInFuture`, `test_Fork_ValidBeforeBoundary`) |
| C-008 | revert path (USDC) | invalid signature / wrong signer | — | — | `test_Pay_RejectsWrongSigner` |
| C-009 | revert path (USDC) | nonce used or cancelled | — | — | `test_Pay_RejectsReuse` (reuse). `cancelAuthorization`: **NO TEST** |
| C-010 | revert path | Teleporter/Warp revert, so the whole pay reverts and the authorization is not spent | — | — | `test_Pay_TeleporterRevertDoesNotSpendAuthorization` |
| C-011 | path | ERC-1271 smart-wallet buyer | — | — | **NO TEST on gateway** (PayRouter: `test_Fork_Erc1271WalletBuyer`) |
| C-012 | revert path (USDC) | a third party calls `USDC.receiveWithAuthorization(..., to=gateway, ...)` directly: "caller must be the payee" | — | — | **NO TEST on gateway** (PayRouter: `test_Fork_RevertWhen_SomeoneElseRedeemsSignature`) |
| C-013 | path | a third party front-runs `pay` with identical arguments | any | same effect, platform tx reverts | **NO TEST** |
| C-014 | event | `PaymentSent(invoiceId, buyer=from, seller, value, nonce, messageID)` (L187) | — | — | `test_Pay_LocksUsdcAndSendsTeleporterMessage` (expectEmit + SendCrossChainMessage decode) |
| C-015 | function | `lockCollateral(uint256)` onlyOwner nonReentrant (L192-197) | owner | `collateralUsdc6 +=`, pulls USDC | `test_LockCollateral` |
| C-016 | revert path | `lockCollateral`: non-owner, `ZeroAmount` | — | — | `test_LockCollateral_OnlyOwnerNonZero` |
| C-017 | event | `CollateralLocked` | — | — | `test_LockCollateral` |
| C-018 | function | `setL1Releaser(address)` once, nonzero (L200-205) | owner | `l1Releaser` | `test_SetL1Releaser_OnceOnlyOwnerNonZero` |
| C-019 | event | `L1ReleaserSet` | — | — | **NO TEST** (never asserted) |
| C-020 | function | `receiveTeleporterMessage(bytes32,address,bytes)` nonReentrant (L211-228) | TM, from `l1Releaser` on L1 | `totalReleasedUsdc6 +=`, transfers USDC | `test_Release_PaysOutAndReducesLocked` |
| C-021 | revert path | `ExitClosed` (L217) | — | — | `test_Release_ClosedWhileReleaserUnset` |
| C-022 | revert path | `NotTeleporter`, `WrongSourceChain`, `WrongOriginSender`, `ZeroAmount`, `ExceedsLocked` (L218-224) | — | — | `test_Release_SourceChecks` |
| C-023 | revert path | release to `to = address(0)` or to a blacklisted `to` (USDC transfer reverts, L226) | — | — | **NO TEST** |
| C-024 | path | a failed inbound message stored by Teleporter while `ExitClosed`, retried after `setL1Releaser` | any via TM `retryMessageExecution` | release | **NO TEST** |
| C-025 | event | `Released(to, amount)` | — | — | `test_Release_PaysOutAndReducesLocked` |
| C-026 | function | `setRequiredGasLimit(uint256)` ≥ 260,000, no upper bound (L232-249) | owner | `requiredGasLimit` | `test_SetRequiredGasLimit_OwnerAndFloor`. Upper bound: **NO TEST** (no check exists) |
| C-027 | event | `GasLimitSet` | — | — | **NO TEST** (never asserted; grep finds only InvoiceBook's `RefundRequiredGasLimitSet`) |
| C-028 | function (view) | `totalLockedUsdc6()` = paid + collateral − released (L237-243) | any | none | `test_LockCollateral`, `test_Release_PaysOutAndReducesLocked`, `invariant_GatewayHoldsLocked` |
| C-029 | property | no owner, rescue or sweep exit | — | — | `test_NoOwnerExitFunctions` |
| C-030 | property | `MIN_REQUIRED_GAS` covers the worst delivery (L53) | — | — | `test_Gas_MinRequiredGas`, `test_Gas_OtherPathsBelowWorst`, `test_MinRequiredGasDeliversWorstCase`, `test_Budget_OneDelivery` |
| C-031 | role | Ownable2Step transfer / accept / renounce | owner | owner | **NO TEST on gateway** |

### UlakMinter (L1) — `contracts/src/UlakMinter.sol`

| ID | Kind | Signature / item | Who | Changes | Tests |
|---|---|---|---|---|---|
| C-032 | revert path | `constructor`: `InvalidConfig` on a zero teleporter, source ID or book (L66-71) | deployer | immutables | `test_Constructor_RejectsZero` |
| C-033 | function | `setGateway(address)` once, nonzero (L78-83) | owner | `gateway` | `test_SetGateway_OnceOnlyOwnerNonZero` |
| C-034 | event | `GatewaySet` | — | — | **NO TEST** |
| C-035 | function | `receiveTeleporterMessage(bytes32,address,bytes)` (L87-108) | TM, from the gateway on Fuji | `totalMintedUsdc6 +=`, mints `amount*1e12`, calls `InvoiceBook.receiveFromMinter` | `test_Receive_MintsScaledAndPaysInvoice`, `test_E2E_*` |
| C-036 | revert path | `NotTeleporter` (L92) | — | — | `test_Receive_RejectsWrongMessenger` |
| C-037 | revert path | `WrongSourceChain` (L93) | — | — | `test_Receive_RejectsWrongChain` |
| C-038 | revert path | `GatewayNotSet` (L95) | — | — | `test_Receive_RejectsWhileGatewayUnset` |
| C-039 | revert path | `WrongOriginSender` (L96) | — | — | `test_Receive_RejectsWrongOriginSender`, `test_E2E_ForeignSenderCannotMint` |
| C-040 | revert path | `ZeroAmount` (L100) | — | — | `test_Receive_RejectsZeroAmount` |
| C-041 | revert path | malformed message (`abi.decode` reverts, L98-99) | — | — | **NO TEST** (the gateway only sends well-formed messages) |
| C-042 | revert path | mint precompile not enabled (L106) | — | — | `test_Receive_RevertsWhenMinterNotEnabled`, `test_E2E_FailedBeforeMintPermissionIsRetried` |
| C-043 | revert path | book reverts, so the mint is undone (L107) | — | — | `test_Receive_AtomicMintUndoneWhenBookReverts` |
| C-044 | event | `MintedForInvoice(invoiceId, buyer, amountUsdc6)` (L105) | — | — | `test_Receive_MintsScaledAndPaysInvoice` (expectEmit at UlakMinter.t.sol:209) |
| C-045 | property | no `receive()` | — | — | `test_Minter_RejectsNativeTransfers` |
| C-046 | path | out-of-gas delivery, then retried with `retryMessageExecution` | any | — | `test_E2E_OutOfGasDeliveryIsRetried` |
| C-047 | role | Ownable2Step | owner | — | **NO TEST** |

### InvoiceBook (L1, `Rail.Minter`) — `contracts/src/InvoiceBook.sol`

| ID | Kind | Signature / item | Who | Changes | Tests |
|---|---|---|---|---|---|
| C-048 | revert path | `constructor`: rail-specific `InvalidConfig` (L184-201) | deployer | immutables | `test_RevertWhen_ZeroKycGate`, `test_RevertWhen_InvalidNativeConfig`, `test_RevertWhen_InvalidErc20Config`, `test_Book_MinterRail_RejectsOtherRailArguments` |
| C-049 | function | `setPayRouter(address)` once, nonzero, **no rail check** (L213-218) | owner | `payRouter` | `test_RevertWhen_SetPayRouterZero`, `test_RevertWhen_SetPayRouterTwice`. Non-owner, event `PayRouterSet`, Minter rail: **NO TEST** |
| C-050 | function | `setMinter(address)` once, nonzero, Minter rail only (L221-227) | owner | `minter` | `test_Book_SetMinter_OnceOnlyOwnerNonZeroMinterRail` (non-owner, zero, twice, WrongRail). Event `MinterSet`: **NO TEST** |
| C-051 | function | `setOperator(address,bool)`, allows `address(0)` (L229-232) | owner | `isOperator` | fixtures; non-owner: `test_RevertWhen_AdminByNonOwner`. Event `OperatorSet`: **NO TEST** |
| C-052 | function | `setRefundRequiredGasLimit(uint256)` nonzero (L234-238) | owner | `refundRequiredGasLimit` | `test_SetRefundRequiredGasLimit` |
| C-053 | function | `createInvoice(uint128,bytes32)` (L245-258) | KYC-verified seller | new invoice, `nextInvoiceId++`, `createdAt=uint64(ts)` | `test_CreateInvoice`, `test_Event_InvoiceCreated` |
| C-054 | revert path | `NotVerified`, `BelowMinimumInvoice` (L246-247) | — | — | `test_RevertWhen_UnverifiedSellerCreatesInvoice`, `test_RevertWhen_ZeroAmountInvoice`, `test_RevertWhen_InvoiceBelowMinimum` |
| C-055 | function | `cancelInvoice(uint256)` Open only (L261-267) | the invoice seller | status becomes Cancelled | `test_CancelInvoice` |
| C-056 | revert path | `NotSeller` (L263) | — | — | `test_CancelInvoice` (other seller). Unissued id: **NO TEST** |
| C-057 | revert path | `NotOpen` (L264) | — | — | Partial: `test_RevertWhen_CancelPartiallyPaid`. Paid, already Cancelled: **NO TEST** |
| C-058 | event | `InvoiceCancelled` | — | — | **NO TEST** |
| C-059 | function | `withdraw()` nonReentrant, pull (L270-281) | anyone with a balance (no KYC check) | balance set to 0, sends `amount*1e12` native | `test_Book_WithdrawSendsNativeOnL1`, `test_Decimals_WithdrawPaysExactly1e12PerUnit`, `test_Event_Withdrawn` |
| C-060 | revert path | `NothingToWithdraw`, reentrancy | — | — | `test_RevertWhen_NothingToWithdraw`, `test_Reentrancy_WithdrawCannotBeReentered` |
| C-061 | path | withdraw by a seller whose KYC was revoked (allowed) | — | — | **NO TEST** |
| C-062 | function | `receiveTokens(...)` (Native rail only) (L288-308) | NativeTokenRemote | payment | Native rail suite (`test_RevertWhen_CallerIsNotRemote` / `WrongSourceChain` / `WrongTokenHome` / `WrongRouter` / `RouterNotSetYet` / `ZeroValue` / `ValueNotWholeUsdcUnit`); WrongRail on the Erc20 book: `test_RevertWhen_NativeEntryOnErc20Rail`. **`receiveTokens` / `payErc20` on the deployed Minter-rail book (WrongRail, L294/L332): NO TEST** (`test_Book_ReceiveFromMinter_WrongRail` tests the reverse: `receiveFromMinter` on a Native book) |
| C-063 | function | `receiveFromMinter(uint256,address,address)` payable nonReentrant (L314-324) | `minter` | `_applyPayment` | `test_Receive_MintsScaledAndPaysInvoice` |
| C-064 | revert path | `WrongRail`, `NotMinter`, `ZeroAmount`, `NotWholeUsdcUnit` (L319-322) | — | — | `test_Book_ReceiveFromMinter_WrongRail`, `test_Book_ReceiveFromMinter_OnlyMinter`, `test_Book_ReceiveFromMinter_RejectsZeroAndDust` |
| C-065 | function | `payErc20(...)` (Erc20 rail) (L328-337) | payRouter | payment | InvoiceBookErc20.t.sol (all) |
| C-066 | function / revert | `refund(uint256)`: **always reverts `RefundBridgeUnavailable` on the Minter rail** (L346-347) | operator | — | `test_Book_RefundRevertsOnMinterRailAndQueueStays`, `invariant_RefundAlwaysReverts` |
| C-067 | revert path | refund `NotOperator`, `RefundDone`, bridge failure (other rails) | — | — | `test_RevertWhen_RefundByNonOperator`, `test_RevertWhen_RefundTwice`, `test_RevertWhen_RefundBridgeFails_RefundStaysPending` |
| C-068 | revert path | `refund` / `getRefund` with an out-of-range id (Panic 0x32) | — | — | **NO TEST** |
| C-069 | branch | `_applyPayment`: buyer not verified, so refund `BuyerNotVerified` (L394-397) | — | queue | `test_UnverifiedBuyer_QueuesFullAmount`, `test_Receive_UnverifiedBuyerQueuesRefund`, `test_E2E_UnverifiedBuyerQueuesRefund` |
| C-070 | branch | `InvalidInvoice`: unissued id (L402) | — | queue | `test_UnissuedInvoiceWithZeroSeller_QueuesRefund` (id 999), `test_Receive_UnknownInvoiceQueuesRefund`, `test_HugeInvoiceId_DoesNotRevert`. **id 0: NO TEST** |
| C-071 | branch | `InvalidInvoice`: Paid / Cancelled / wrong seller | — | queue | `test_PaidInvoice_QueuesRefund`, `test_CancelledInvoice_QueuesRefund`, `test_WrongSeller_QueuesRefund` (**Native rail only**; Minter rail via OneWay.invariant handler only) |
| C-072 | branch | `SellerNotVerified` (L407-410) | — | queue | `test_RevokedSeller_QueuesRefund`, `test_Event_RefundQueued_EveryReason` (Native rail only) |
| C-073 | branch | apply partial / full (L412-421) | — | invoice, `sellerBalanceUsdc6` | `test_PartialThenFullPayment`, `test_FullPaymentInOne`, `test_E2E_PartialThenFull`, `test_E2E_FullInOnePayment`, `testFuzz_PaymentsConserveFunds` |
| C-074 | branch | overpayment, so refund `Overpayment` (L423-425) | — | queue | `test_Overpayment_QueuesExcess`, `test_Receive_OverpaymentQueuesRefund`, `test_E2E_OverpaymentQueuesRefund` |
| C-075 | event | `PaymentApplied(id, buyer, seller, applied, paidTotal, status)` (L421) | — | — | `test_Event_PaymentApplied_PartialThenPaid`, `test_Event_Overpayment_AppliedThenRefundQueued` |
| C-076 | event | `RefundQueued(refundId, buyer, fullInvoiceId, amount, reason)` (L450) | — | — | `test_Event_RefundQueued_EveryReason` |
| C-077 | cast | `invoiceId` > uint64 is saturated to `type(uint64).max` in storage (L440) | — | — | `test_HugeInvoiceId_DoesNotRevert`, `test_Event_RefundQueued_EveryReason` (`uint64.max + 7`) |
| C-078 | cast | `amountUsdc6.toUint96()` (L444), reverts above 2^96−1 | — | — | **NO TEST** (unreachable with real USDC supply) |
| C-079 | state | remaining balance of a Partial invoice < `MIN_PAYMENT_USDC6` (see CF-2) | — | — | **NO TEST** |
| C-080 | path | cancel or KYC revoke between Fuji `pay` and L1 delivery | — | queue | `OneWay.invariant.t.sol` handler (random `cancel` / `setKyc` / `relay`); **no explicit test** |
| C-081 | role | Ownable2Step | owner | — | **NO TEST on book** |

### KycGate (L1) — `contracts/src/KycGate.sol`

| ID | Kind | Signature / item | Who | Changes | Tests |
|---|---|---|---|---|---|
| C-082 | function | `setVerified(address,bool)` (L23-25) | owner | `_verified`, emits even when nothing changes | `test_OwnerCanVerifyAndRevoke` |
| C-083 | function | `setVerifiedBatch(address[],bool)` (L28-32) | owner | as above | `test_Batch`. Empty array, or zero address mid-batch: **NO TEST** |
| C-084 | revert path | non-owner / `ZeroAddress` (L40) | — | — | `test_RevertWhen_NotOwner`, `test_RevertWhen_ZeroAddress` |
| C-085 | function (view) | `isVerified` default false | any | — | `test_DefaultIsUnverified` |
| C-086 | role | Ownable2Step | owner | — | `test_OwnershipIsTwoStep` |

### PayRouter (ICTT, not deployed) — `contracts/src/PayRouter.sol`

| ID | Kind | Signature / item | Who | Tests |
|---|---|---|---|---|
| C-087 | function | `payNonce` (tag `Ulak.Pay.v1`, L99), `pay(...)` (L124-163): EIP-3009, then `TOKEN_HOME.sendAndCall` with `fallbackRecipient = TREASURY_L1` | any | PayRouter.t.sol (nonce spec, mismatch, minimum), PayRouter.fork.t.sol (13 fork cases: payee check, replay, swap, expiry, validAfter, ERC-1271, TokenHome revert), PayRouterGas.fork.t.sol, IcttIntegration.fork.t.sol |
| C-088 | function | `setGasLimits(required, recipient)`: recipient ≥ 130k and `required ≥ recipient*64/63 + 107k` (L168-184) | owner | `test_SetGasLimits`, `test_RevertWhen_GasLimitsInvalid`, `test_RevertWhen_ConstructorGasLimitsTooLow`, `test_SetGasLimits_EmitsEvent`, `test_RevertWhen_SetGasLimitsByNonOwner`, `RemoteDeliveryGas.t.sol` |

### Test file map

| File | Target |
|---|---|
| UlakGateway.fork.t.sol | Gateway on a Fuji fork (real USDC and Teleporter, mock Warp) |
| UlakMinter.t.sol | Minter, plus the Minter-rail book (setMinter, receiveFromMinter, refund revert, withdraw) |
| OneWayIntegration.fork.t.sol | E2E gateway → real Teleporter ×2 → minter → book; retries |
| OneWay.invariant.t.sol | One-way solvency invariants (mock USDC without signature check) |
| OneWayGas.t.sol, OneWayDeliveryBudget.fork.t.sol | `MIN_REQUIRED_GAS` derivation; live-L1 fork delivery budget |
| InvoiceBook.t.sol, InvoiceBookEvents.t.sol, InvoiceBook.invariant.t.sol | Book on the **Native** rail (shared `_applyPayment` core) |
| InvoiceBookErc20.t.sol | Erc20 rail |
| KycGate.t.sol | KycGate |
| PayRouter*.t.sol, IcttIntegration.fork.t.sol, RemoteDeliveryGas.t.sol, ReceiveTokensGas.t.sol, PayVectors.fork.t.sol | ICTT rail |
| OneWayVectors.fork.t.sol, PayVectors.fork.t.sol | Write JSON vectors for frontend nonce/signature tests |

---

## 2. Manual review checklist

| # | Item | Verdict | Evidence |
|---|---|---|---|
| R1 | Authorization | OK | Gateway: owner-only `lockCollateral`, `setL1Releaser`, `setRequiredGasLimit` (L192, 200, 232). Release has three source checks (L217-220). Minter: TM, chain and gateway checks (L92-96). Book: `receiveFromMinter` requires `msg.sender == minter` (L320); `createInvoice` requires a KYC'd seller (L246); `cancelInvoice` is seller-only (L263). `pay` is permissionless by design; the signature is the authorization. Minor: `setPayRouter`, `setOperator` and `setRefundRequiredGasLimit` have no rail check and are dead on the Minter rail (CF-11). |
| R2 | Reentrancy and CEI | OK | Gateway `pay`: state write L168 before external calls, `nonReentrant` L164. Release: `totalReleased` L225 before transfer L226. Book `withdraw`: zeroes L273 before `sendValue` L279. Minter has no guard but is callable only by TM, which has `receiverNonReentrant` (TeleporterMessenger.sol:248, 346), and calls the book, which is `nonReentrant` (L317). Minter emits before the mint (L105); a revert undoes it. |
| R3 | Teleporter failure and retry | OK | Delivery: TM checks `gasleft() >= requiredGasLimit` (TeleporterMessenger.sol:764); if this check fails, the **whole relay tx reverts** and the message is not received. Otherwise the receiver reverting stores `receivedFailedMessageHashes` (L790-793) and the message counts as received (no replay). Anyone may `retryMessageExecution` with all remaining gas (L343-392); a failed retry reverts and keeps the entry; a success deletes it (L372). Minter reverts (source check, `GatewayNotSet`, mint permission, OOG) therefore leave a retryable failed message; nothing is minted. Tested: `test_E2E_OutOfGasDeliveryIsRetried`, `test_E2E_FailedBeforeMintPermissionIsRetried`. Gateway inbound: `ExitClosed` (L217) causes stored failed messages that become executable later (CF-9). |
| R4 | Gas limits and 63/64 | OK by margin (assurance gap CF-8) | Worst path is 199,367 (L49-53). TM checks gasleft before payload encoding and then CALLs with `requiredGasLimit` (L764, L785, L799-821). A minimal-gas relayer gives the callee about 63/64 × (260,000 − encoding overhead), roughly 255k, which is greater than 199k. `allowedRelayerAddresses` is empty (Gateway L182), so anyone can relay. No test relays with exactly the minimal outer gas. The delivery path has no loops (constant gas). `setRequiredGasLimit` has no upper bound (CF-6). |
| R5 | 1e12 scaling and rounding | OK | Minter mints `amount*1e12` (L103); the book takes `msg.value/1e12` after `% 1e12 == 0` (L322-323); withdraw sends `amount*1e12` (L279). No remainder can arise. Overflow needs amount > 1.15e65, which is impossible. |
| R6 | Overpayment goes to the refund queue | OK (code); FINDING (refunds can never leave) | L412-425 apply `min(amount, remaining)` and queue the rest. Refunds can never be paid out on this deployment (CF-1). |
| R7 | Paying a cancelled invoice | OK (code) / FINDING (consequence) | Cancelled → `InvalidInvoice` refund (L402-404). API pre-check refuses it (frontend/src/server/pay.ts:90), but a cancel while the payment is in flight still queues a refund, and that refund is frozen (CF-4). |
| R8 | KYC revoked in flight | OK (code) / FINDING (consequence) | Buyer: L394. Seller: L407. Both are checked at delivery time, not at Fuji `pay` time. The amount is queued and frozen (CF-4). No explicit test of revoke-after-pay-before-relay (C-080). |
| R9 | Invoice id bounds | OK | id 0 and ids ≥ `nextInvoiceId` have status `None`, so `InvalidInvoice` (L402; ids start at 1, L115). For ids above uint64, the stored `Refund.invoiceId` is saturated with an explicit ternary before the cast (L440), so there is no silent truncation; the event keeps the full uint256 (L450). The gateway and the message carry a uint256 (Gateway L183, Minter L98). Ambiguity at exactly 2^64−1: CF-10. |
| R10 | Event field correctness | OK | Gateway `PaymentSent` fields equal the call arguments and the returned messageID (L187, asserted in the test). `Released` (L227). Minter `MintedForInvoice` uses the decoded values (L105). Book `PaymentApplied` emits `applied`, the new `paid` and the new status after the writes (L418-421). `RefundQueued` uses `refundId = length` before the push (L434). `Withdrawn` carries the zeroed amount (L274). KycGate emits `VerificationSet` even when nothing changes (cosmetic). |
| R11 | Zero address / zero amount | OK | Constructors reject zeros (Gateway L112-116, Minter L66-71, Book L184-201). Pay minimum is 10,000 (L165). Minter and book reject 0 (Minter L100, Book L321). Release `ZeroAmount` (L223). Release `to == 0` is not checked; USDC reverts (CF-12, future-only). Seller `0` in a message hits the `None` status (comment at L401, `test_UnissuedInvoiceWithZeroSeller_QueuesRefund`). `setOperator(address(0))` is accepted (P3). |
| R12 | One-time setters | OK | `setL1Releaser` (Gateway L201), `setGateway` (Minter L79), `setMinter` (Book L223), `setPayRouter` (Book L214): set once, nonzero, owner only. `renounceOwnership` is inherited and unrestricted. Renouncing before a one-time setter is called would brick the deployment; that the deployed setters are already set is inferred from the live end-to-end demo (README:227, 254), not verified on chain here. |
| R13 | uint96 refund cast | OK | `SafeCast.toUint96` (L444) reverts instead of truncating. It cannot be hit: amounts derive from USDC values, and 2^96 base units is about 7.9e22 USDC. If it were hit, the delivery would fail and could be retried, so no loss. |
| R14 | createdAt uint64 | OK | `uint64(block.timestamp)` (L252) is safe for about 5.8e11 years. |
| R15 | Message seller ≠ invoice seller | OK (code) | L402 gives `InvalidInvoice` and queues a refund (frozen, CF-1). `seller` is bound into the nonce (Gateway L136), so the platform cannot swap it. The API checks `inv.seller === p.seller` with a checksummed `getAddress` (pay.ts:24, 90). |
| R16 | Fee-on-transfer / USDC blacklist or pause | Needs test (CF-13) | The gateway credits `value`, not the balance delta (L168); this is correct only if USDC charges no fee (current FiatToken has none). Blacklist and pause behaviour cannot be verified from the repo (FiatToken source not vendored; the mock models neither). Expected from Circle's semantics: a blacklisted buyer makes `pay` revert with no state change. A blacklisted gateway makes every `pay`, `lockCollateral` and future release revert, freezing the locked USDC; this is not a loss on the L1 side. |
| R17 | EIP-3009 window and front-running | OK | The gateway passes `validAfter` / `validBefore` through to USDC, which enforces them (mock: MockFiatTokenEip3009.sol:31-34 mirrors Circle). A third party cannot redeem directly: `to == msg.sender` is required (IFiatTokenV2.sol:10-11; tested only for PayRouter). A front-runner can only resubmit the identical `pay` (all 9 arguments are bound: the nonce binds invoice, seller, value and salt; the signature binds from, to, value, window and nonce), giving the same economic result (CF-7). The frontend signs `validAfter = 0`, `validBefore = now + 1h` (frontend/src/lib/pay.ts:151-167). The API checks a 30 s margin and that validAfter is in the past (server/pay.ts:82-83) but has **no upper bound on validBefore**. That is harmless: a signature not submitted stays redeemable only by `gateway.pay`, with the same binding. |
| R18 | payNonce binding completeness | OK | It hashes the tag, invoiceId, seller, amount, salt, L1 chain ID, minter, book and gateway (L132-144). `from`, the Fuji chain and the USDC contract are bound by the EIP-712 signature and domain. `requiredGasLimit` is intentionally not bound (floor enforced). The tag differs from PayRouter's (`Ulak.Pay.oneway.v1` vs `Ulak.Pay.v1`) and so does `to`, so signatures do not cross over. Tested: `test_PayNonce_BindsDestinations`, `test_Pay_NonceBindsEveryField`. |

---

## 3. Candidate findings

| ID | Sev | Symptom | Root cause | Reproducing test (suggested) | Frontend/API mitigation |
|---|---|---|---|---|---|
| CF-1 | **P1** (money locked by the contract; UI copy is false for this deployment). Rated P1, not P0: no theft or unbacked mint, bounded by the API pre-check, and the queue is documented. | Every queued refund (overpayment, unverified buyer, cancelled, paid or unknown invoice, wrong seller, revoked seller) is locked in the deployed InvoiceBook with no contract path out. The UI promises "Queued: returns when the C-Chain exit opens." (frontend/src/components/receipt/Outcome.tsx:10, lib/journey.ts:92, OpsDashboard.tsx:82, config/env.ts:22; README:256/440). Opening the exit (`UlakGateway.setL1Releaser`) cannot free these coins. The only recovery is off-contract: mint replacement native USDC with the nativeMinter admin (README:450) and send it through a future releaser. That is a privileged, red-line action, and it breaks the 1:1 supply vs locked proof, because the book's coins stay immobile. | `refund` reverts unconditionally on `Rail.Minter` (InvoiceBook.sol:347). `RAIL` is immutable (L87, L202). There is no upgrade, and no other function sends native out except `withdraw`, which pays only `sellerBalanceUsdc6` (L270-281). The backing USDC stays locked in the gateway. | Minter-rail book: queue an overpayment refund, then assert that no callable selector (owner or operator) can reduce `address(book).balance` below `sellerCredit`. Static: no function except `withdraw` reaches `sendValue` or `call{value}`. | Partial: `/api/pay` refuses payments that would only be refunded (server/pay.ts:85-95). It cannot prevent CF-3, CF-4 or CF-5. The UI copy above is a doc-truth issue to fix (AGENTS rule 2). |
| CF-2 | P2 (invoice cannot be completed) | A Partial invoice whose remaining balance is between 1 and 9,999 base units (< 0.01 USDC) can never become Paid through the product, and the seller cannot cancel it. | Minimum 10,000 per payment (Gateway L165; API `below_minimum` server/pay.ts:75; UI `parseUsdc` lib/amount.ts:14,27), with no rule that the remainder after a partial payment be 0 or ≥ the minimum (PayInvoice.tsx:95-96; amount ≤ remaining at server/pay.ts:92). `cancelInvoice` works only on Open invoices (InvoiceBook L264). The guarantee in comment L42-43 holds only for the first payment. | `createInvoice(15_000)`; deliver 10_000; assert remaining = 5_000 < `MIN_PAYMENT_USDC6`; the API returns `overpayment` for 10_000 and `below_minimum` for 5_000; `cancelInvoice` reverts `NotOpen`. | None. A fix belongs in the UI/API (reject partials leaving 0 < rest < 0.01), since the contracts cannot change. |
| CF-3 | **P1** | Two concurrent payments that each fit the open balance overpay together; the excess is queued and frozen (CF-1). | `/api/pay` reads `remaining` from L1 state only (server/pay.ts:88-92) and does not count payments already sent but not yet delivered. The contract handles this correctly (L412-425), but on the Minter rail the refund is permanent. | Fork/E2E: invoice of 1.00; two buyers each sign 1.00; submit both before relaying; relay both; expect 1 Paid plus 1 Overpayment refund of 1.00 that `refund` cannot send. | Partial: no API test covers in-flight accounting. |
| CF-4 | P1 (known limitation) | A cancel, a buyer or seller KYC revoke, or another payment completing the invoice between Fuji `pay` and L1 delivery sends the full amount to the frozen queue. A relayer outage widens the window (README:450, watchdog about 1 min). | Business checks run at delivery (InvoiceBook L394-410), not at `pay`. Acknowledged in the server/pay.ts:85-87 comment. | Explicit one-way E2E: pay, then `kyc.setVerified(buyer,false)` or `cancelInvoice`, then relay; assert the refund is queued and `refund` reverts. | API pre-check only. Consider no on-chain "pending" marker. |
| CF-5 | P2 (needs test) | Anyone holding a valid signed authorization can call `UlakGateway.pay` directly and bypass every API pre-check (KYC, open balance, invoice state). Funds go to the frozen queue. A signature the API rejected with 409 stays valid until `validBefore` (1 h). | `pay` is permissionless (L154) and does no L1 checks (by design, one-way). | Fork: a buyer self-submits `pay` for a Cancelled invoice; relay; refund is frozen. | The API does not persist rejected signatures. Risk is mainly self-harm. The UI could suggest `cancelAuthorization` after a 409. |
| CF-6 | P2 (owner-only misconfiguration) | If the owner sets `requiredGasLimit` above what any relayer or the L1 block gas limit can provide, every message sent afterwards can never be delivered: USDC locked, nothing minted, no on-chain recovery. | `_setGasLimit` has a floor only (Gateway L245-247). The limit is fixed inside each sent message; TM reverts the relay at L764 instead of storing a failed message. `retrySendCrossChainMessage` resends the same limit. | Unit: `setRequiredGasLimit(type(uint256).max)` succeeds; with mock TM, relay reverts "insufficient gas". | Deployment scripts only (not checked here). |
| CF-7 | P3 (needs test) | A third party front-runs the platform's `pay` with the same calldata. The payment succeeds, but the platform's tx (whose hash the API already returned) reverts "authorization is used". The `?tx=` journey may show a failure for a payment that went through. | Permissionless `pay` (L154). The API returns `txHash` immediately (server/pay.ts:121). | Fork: submit identical `pay` from another account first; check the UI/journey state for the platform's reverted hash. | Unknown; needs UI test. |
| CF-8 | P3 (assurance gap) | No test relays at the exact 63/64 boundary with minimal outer gas; the safety margin (about 255k available vs 199k used) is argued, not pinned. A griefing relayer could at worst cause a retryable failure, if the worst path ever grew. | TeleporterMessenger.sol:764 vs 785; `allowedRelayerAddresses` empty (Gateway L182). | Real-TM test: call `receiveCrossChainMessage{gas: g}` with the smallest `g` that passes L764 and assert `MessageExecuted` on the worst path. | — |
| CF-9 | P3 (future-only) | Messages that reach the gateway while `l1Releaser == 0` are stored as failed (`ExitClosed`) and become executable by anyone once `setL1Releaser` names their origin sender. | Check order L216-220 plus TM failed-message storage (L790-793). | Fork: deliver a release message from address X before `setL1Releaser(X)`, then set it and retry; funds move. | Deployment checklist: confirm the releaser address sent nothing earlier. |
| CF-10 | P3 | `Refund.invoiceId` cannot tell id 2^64−1 from any larger id. | Saturation at L440 (documented). The event keeps the full id. | Existing `test_Event_RefundQueued_EveryReason` already shows it. | Ops page should read ids from the event. |
| CF-11 | P3 | `setPayRouter`, `setOperator` (accepts `address(0)`) and `setRefundRequiredGasLimit` work on the Minter rail but have no effect; KycGate emits `VerificationSet` on no-op writes. | InvoiceBook L213-238 (no `RAIL` check); KycGate L39-43. | Unit on the Minter book. | — |
| CF-12 | P3 (future-only) | A release message with `to == 0` or a blacklisted `to` fails permanently (retry also fails). | No `to` check (Gateway L222-226). | Unit with `setL1Releaser` and `to = 0`. | — |
| CF-13 | P2 (needs test, speculative) | USDC blacklisting the gateway would halt payments and freeze locked USDC; blacklisting or pausing reverts `pay` before any state change. | External: Circle FiatToken modifiers (source not in repo). | Fuji fork: prank the USDC blacklister, blacklist the gateway, then the buyer; `pay` reverts and `totalPaidUsdc6` is unchanged. | API simulation (`simulateContract`, server/pay.ts:111-114) would surface the revert as `would_revert`. |
| CF-14 | P3 (informational) | A seller whose KYC was revoked can still `withdraw` credited funds. | No KYC check in `withdraw` (L270-281). The L1 txAllowList is the real gate. | Unit: revoke seller, then withdraw succeeds. | — |

No P0 (theft or unbacked mint) was found. Mint requires TM, the Fuji C-Chain source and the gateway origin. The gateway has no owner exit. The release exit is closed (`l1Releaser == 0`). Solvency invariants exist (`OneWay.invariant.t.sol`).

---

## 4. Branch and assertion gaps (no test asserts these)

- Book (deployed Minter rail): `receiveTokens` and `payErc20` → `WrongRail` (L294, L332); both are callable entry points on the deployed contract.
- Gateway: `pay` with `validAfter` in the future; ERC-1271 buyer; direct `USDC.receiveWithAuthorization` by a non-payee; identical-calldata front-run; `cancelAuthorization` before `pay`; release to `address(0)` or a blacklisted address; retry of a stored inbound message after `setL1Releaser`; `setRequiredGasLimit` upper bound (none); Ownable2Step transfer.
- Events never asserted: `GasLimitSet`, `L1ReleaserSet` (Gateway); `GatewaySet` (Minter); `MinterSet`, `PayRouterSet`, `OperatorSet`, `InvoiceCancelled` (Book).
- Minter: malformed message (`abi.decode` revert); Ownable2Step.
- Book:
  - `cancelInvoice` on a Paid invoice, an already Cancelled invoice, or an unissued id;
  - payment to invoice id 0;
  - `refund` / `getRefund` with an out-of-range id;
  - `setPayRouter` by a non-owner, and on the Minter rail;
  - withdraw after the seller's KYC is revoked;
  - `toUint96` overflow (unreachable);
  - dust remainder (CF-2);
  - explicit in-flight cancel or KYC revoke on the one-way path (only the random invariant handler covers it);
  - concurrent overpayment (CF-3).
- Minter-rail coverage of `InvalidInvoice` (Paid, Cancelled, wrong seller) and `SellerNotVerified` comes only through the shared `_applyPayment` core tested on the Native rail, plus the OneWay invariant handler.
- KycGate: empty batch; zero address in the middle of a batch (whole batch reverts).
- 63/64 boundary delivery with minimal outer gas through the real TeleporterMessenger (CF-8).
