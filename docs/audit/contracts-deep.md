# Contracts deep run (son_rotus, Phase 1): Aderyn, Gambit mutation testing, Halmos

Scope: the four deployed contracts in `contracts/src`: `UlakGateway` (Fuji), and `UlakMinter`, `InvoiceBook` and `KycGate` (Ulak L1). `PayRouter` is not deployed and appears only where Aderyn reports it.

How the runs were isolated:
- Every run used a scratch copy of `contracts/` (`rsync --exclude out --exclude cache`). Nothing in `contracts/` or `~/Projects/ulak` was changed.
- No chain transaction was sent.
- Fork tests used only the local proxy `127.0.0.1:8645` at the pinned Fuji block 62,048,439. The Foundry RPC cache already held that block, so each fork suite ran in about 0.2 s.
- `OneWayDeliveryBudget.fork.t.sol` forks the **live L1 head** with no block pin. It was removed from the mutation workers so the managed L1 node was never hit.
- Deployed contracts are frozen. Every finding below is therefore a test or a documentation item, never a source change.

Date: 2026-12-05 (Europe/Istanbul), 02:50–03:40.

## 1. Tools

| Tool | Version | Source and verification | How it was run |
|---|---|---|---|
| Aderyn | 0.6.8 | github.com/Cyfrin/aderyn, GPL-3.0, Cyfrin org. **The repo is archived; Cyfrin has retired Aderyn.** The v0.6.8 release has no binaries, and `aderyn-installer.sh` only prints "Official CLI installation and update downloads have been withdrawn" and exits 1. npm has no `@cyfrin/aderyn` or `aderyn` package. The release `source.tar.gz` has sha256 `2d4afdb52bae30f8488e5d9470a281d284c0b286455b61b474e6c2e7dafe343a`, which matches the published `.sha256`. | Built from that tarball with cargo. `CARGO_HOME` and the target dir were in scratch. The build used the pinned `nightly-2025-09-20`, which `aderyn_driver` needs (`#![feature]`); rustup auto-installed it and **it was uninstalled again afterwards**. Command: `aderyn . -s src`. 88 detectors, 7 source units, 721 nSLOC, about 1 s. |
| Certora Gambit | v1.0.6 (latest, 2025-05-08) | github.com/Certora/gambit, MIT, Certora org. Release asset `gambit-macos-v1.0.6`, universal Mach-O, sha256 `cf8b48e9dad8d10fa2ea7c5a4497fa3eda17eac2d77c653c2699872484aa1a01`. GitHub publishes no digest for it. | Binary in the scratch dir. Compiler: solc 0.8.25 from Foundry's svm, `--evm-version shanghai --optimize`, the `foundry.toml` remappings with absolute targets. 1,064 raw mutants, of which **275 compiled** and were kept. |
| Halmos | 0.3.3 (latest release) | github.com/a16z/halmos, AGPL-3.0, a16z org. Official image `ghcr.io/a16z/halmos:0.3.3`, the Docker route in the halmos README; repo digest `sha256:de74af2ec2d29acb52673790f69eca054bf1b2da550df9d6b617d70c22fe4ba5`, linux/amd64 under emulation. A venv was not possible: the system Python is 3.9, and halmos needs ≥ 3.11. | `docker run -i`, with the scratch project piped in as a tar; Docker Desktop shows `/private/tmp` bind mounts as empty. The image has forge 1.2.3. Options: `--solver-timeout-assertion 0 --default-bytes-lengths 0,32,65,128,160`. |
| Foundry | forge 1.5.1-stable | already installed (TOOLS.md) | mutant runs: `forge test --fail-fast`, `FOUNDRY_FUZZ_RUNS=64 FOUNDRY_FUZZ_SEED=0x1234 FOUNDRY_INVARIANT_RUNS=16 FOUNDRY_INVARIANT_DEPTH=32`, 4 parallel worker copies |

Time used: Aderyn about 12 min, which **exceeded the 10 min cap by about 2 min** (the source build, because no binary exists any more; the scan itself takes about 1 s). Mutation took about 37 min of the 45 min cap. Halmos took about 15 min of the 30 min cap.

Left on the machine: nothing outside the session scratch dir. The Docker image `ghcr.io/a16z/halmos:0.3.3` (2.6 GB) was removed after the runs; pulling it again takes about 3 min. The rustup nightly toolchain was uninstalled.

## 2. Aderyn (src/, lib and test excluded)

Aderyn reported 2 High and 5 Low detectors. Lines refer to `contracts/src` as of this run.

| # | Detector (severity) | Location | Verdict | Reason |
|---|---|---|---|---|
| A-1 | contract-locks-ether (High) | InvoiceBook.sol:36 | **False positive as stated; maps to known CF-1** | `withdraw()` (L270-281) sends native USDC out with `Address.sendValue` (L279). Aderyn does not recognise the OZ helper as a withdraw. The real, already-known part is that **queued refunds** on the Minter rail have no exit: `refund` reverts `RefundBridgeUnavailable` at L347. That is CF-1 in inv-contracts.md (P1, documented). Nothing new. |
| A-2 | reentrancy-state-change (High) | InvoiceBook.sol:246 (`createInvoice`) | False positive | The "external call" is `KYC.isVerified(msg.sender)`. The interface declares it `view`, so it compiles to a STATICCALL that cannot change state. `KYC` is an immutable, owner-deployed `KycGate` (L88/L203). |
| A-3 | centralization-risk (Low) | InvoiceBook.sol:36, 213, 221, 229, 234; KycGate.sol:13, 23, 28; UlakGateway.sol:40, 192, 200, 232; UlakMinter.sol:29, 78; PayRouter.sol:25, 170 (not deployed) | Known and accepted | This is the documented trust model: an Ownable2Step owner, one-time setters, no owner exit for locked USDC (`test_NoOwnerExitFunctions`). The owner's only path to moving locked USDC is `setL1Releaser` (L200) followed by L1 messages. That action is a son_rotus §3 red line, and the releaser is unset today (R12 in inv-contracts.md). |
| A-4 | costly-loop (Low) | KycGate.sol:29 | Known and accepted | SSTORE in an owner-only batch loop. The owner picks the batch size. |
| A-5 | large-numeric-literal (Low) | InvoiceBook.sol:44; UlakGateway.sol:46, 53; PayRouter.sol:32, 38 | False positive (style) | `10_000` and `260_000` already use underscores. |
| A-6 | non-reentrant-not-first (Low) | UlakGateway.sol:192 (`onlyOwner nonReentrant`) | False positive | `onlyOwner` makes no external call, so the order does not matter. Removing `nonReentrant` here is also unobservable (mutant M2, §3.4). |
| A-7 | require-revert-in-loop (Low) | KycGate.sol:29 | Known and accepted (intended) | A zero address anywhere in a batch reverts the whole batch, which is atomic by design. Now pinned by `test_Kyc_BatchIsAtomic`. |

No Aderyn result is a new issue.

## 3. Mutation testing (Gambit)

### 3.1 Setup
- Mutants came from `UlakGateway.sol`, `UlakMinter.sol`, `InvoiceBook.sol` and `KycGate.sol`, each with `contract` set to that file's contract. Operator counts:

  | Operator | Mutants |
  |---|---|
  | if-condition | 114 |
  | binary-op | 60 |
  | delete-expression | 54 |
  | assignment | 29 |
  | swap-args | 15 |
  | unary | 3 |

- Mutant 91 (`InvoiceBook.sol:184`, `if (true) revert InvalidConfig()`) does not compile under forge: solc error 1284, "immutables read but never assigned". It is excluded from the scores, leaving **274 valid mutants**.
- Each mutant was copied over the source in a worker copy (M13 was confirmed killed the same way after the new test was added), the suite was run with `--fail-fast`, and the original was restored afterwards.
- Test set "full" = every non-fork test, plus `UlakGateway.fork.t.sol` and `OneWayIntegration.fork.t.sol` through the proxy cache. Excluded: `OneWayDeliveryBudget.fork.t.sol` (live L1 head), the `*Vectors.fork.t.sol` files (they write files), and the `PayRouter*` and `IcttIntegration` fork tests (PayRouter is out of scope).
- Gambit v1 has no operator for modifiers or `emit`. Removing `onlyOwner` or `nonReentrant` was therefore checked with 16 hand-written mutants (M1–M16, §3.4).

### 3.2 Scores

| Contract | Valid mutants | Run A: full suite (existing tests) | Run B: full suite minus `OneWayGas.t.sol` | Run C: **non-fork tests only** (existing) | Run D: non-fork + `ContractsDeep.t.sol` (proposed) |
|---|---|---|---|---|---|
| UlakGateway | 61 | 61 / 61 = **100%** | 100% | **18 / 61 = 29.5%** | 61 / 61 = **100%** |
| UlakMinter | 29 | 28 / 29 = 96.6% (survivor: 80) | 96.6% (same) | not run | 29 / 29 = 100% |
| InvoiceBook | 173 | 172 / 173 = 99.4% (survivor: 120) | 99.4% (same) | not run | 173 / 173 = 100% |
| KycGate | 11 | 11 / 11 = 100% | 100% | not run | 11 / 11 = 100% |
| **Total** | **274** | **272 / 274 = 99.3%** | 99.3% | — | **274 / 274 = 100%** |

How to read the table:
- **Run B** shows that no mutant is killed only by the `test_Gas_*` measurements. `test_Gas_MinRequiredGas` was the first failing test for 62 mutants in Run A, but its `_deliver` also checks that the book received the money, so those kills are behavioural.
- **Run C** shows that UlakGateway's behaviour is pinned almost entirely by the **fork** tests: 43 of 61 mutants survive without them (CD-1).

Manual modifier mutants:

| Test set | Killed | Survived |
|---|---|---|
| Existing full suite | 9 / 16 | 7 |
| With `ContractsDeep.t.sol` | 12 / 16 | 4 |

The 4 that survive are all `nonReentrant` removals and are equivalent on the deployed configuration (§3.4).

### 3.3 Gambit survivors (Run A) and the missing test

| Mutant | File:line | Mutation | Why no existing test kills it | Killing test (verified) |
|---|---|---|---|---|
| 80 | UlakMinter.sol:100 | `if (amountUsdc6 == 0) revert ZeroAmount();` becomes `if (false) …` | With the real book, a zero amount still reverts in `InvoiceBook.receiveFromMinter` (L321). The book's error is also named `ZeroAmount()`, so it has the **same selector** as the minter's, and `test_Receive_RejectsZeroAmount` cannot tell which contract reverted. The minter's own guard is untested. The mutant is equivalent on the deployed pair but would not be after a book change. | `test_Minter_RejectsZeroAmountOwnGuard` (permissive book stub). Mutant 80 now **KILLED** ("next call did not revert as expected"). |
| 120 | InvoiceBook.sol:230 | `isOperator[account] = enabled` becomes `= true` | Operators are only ever enabled in fixtures; no test revokes one. On the Minter rail the effect is nil, because `refund` reverts before the operator check (L347). | `test_Book_SetOperator_RevokeClearsFlag` (also asserts `OperatorSet`, which was never asserted). Mutant 120 **KILLED**. |

Fork-only coverage of UlakGateway, from Run C. These 43 mutants survive when the two fork files are not run; all of them are killed by the fork suite:
- constructor immutables: ids 1–4 and 6 (L117–121);
- `BelowMinimumPayment`: ids 8–10 (L165);
- `InvoiceNonceMismatch`: ids 11–12 (L166);
- `lockCollateral`: ids 16–21 (L193–195);
- `setL1Releaser`: ids 22–26 (L201–203);
- **every check on the only USDC exit**: ids 27–43 (L217–226; `ExitClosed`, `NotTeleporter`, `WrongSourceChain`, `WrongOriginSender`, `ZeroAmount`, `ExceedsLocked`, the release bookkeeping, the transfer);
- `setRequiredGasLimit` body: id 44 (L233);
- `_locked()` arithmetic: ids 45, 46, 51 (L242);
- gas floor disabled: id 57 (L246).

`ContractsDeepGatewayTest` kills all 43 on a local EVM with mocks. Run D was verified per mutant.

### 3.4 Manual modifier mutants

| Id | File:line | Removed | Existing suite | With ContractsDeep | Note |
|---|---|---|---|---|---|
| M1 | UlakGateway.sol:192 | `onlyOwner` (lockCollateral) | killed | killed | |
| M2 | UlakGateway.sol:192 | `nonReentrant` (lockCollateral) | survived | survived | Equivalent on deployed config: owner-only; USDC is FiatToken, which has no transfer hooks. |
| M3 | UlakGateway.sol:200 | `onlyOwner` (setL1Releaser) | killed | killed | |
| M4 | UlakGateway.sol:232 | `onlyOwner` (setRequiredGasLimit) | killed | killed | |
| M5 | UlakGateway.sol:164 | `nonReentrant` (pay) | survived | survived | Equivalent on deployed config. The only callees are the immutable FiatToken (`receiveWithAuthorization`, no hooks) and TeleporterMessenger (`sendCrossChainMessage`, no callback). A killing test would need a malicious token, and `USDC` cannot be one. Defence in depth; accepted. |
| M6 | UlakGateway.sol:214 | `nonReentrant` (receiveTeleporterMessage) | survived | survived | Equivalent: only TM may call (L218), and TM has its own `receiverNonReentrant`; `safeTransfer` goes to FiatToken. |
| M7 | UlakMinter.sol:78 | `onlyOwner` (setGateway) | killed | killed | |
| M8 | InvoiceBook.sol:213 | `onlyOwner` (setPayRouter) | **survived** | **killed** | No non-owner test existed (inv-contracts C-049). `test_Book_SetPayRouter_OnlyOwner`. |
| M9 | InvoiceBook.sol:221 | `onlyOwner` (setMinter) | killed | killed | |
| M10 | InvoiceBook.sol:229 | `onlyOwner` (setOperator) | killed | killed | |
| M11 | InvoiceBook.sol:234 | `onlyOwner` (setRefundRequiredGasLimit) | killed | killed | |
| M12 | InvoiceBook.sol:270 | `nonReentrant` (withdraw) | killed | killed | |
| M13 | InvoiceBook.sol:316 | `nonReentrant` (receiveFromMinter) | **survived** | **killed** | **Not equivalent.** Gateway messages set `allowedRelayerAddresses = []`, so anyone can relay on the L1. A seller contract's `receive()`, running during `withdraw()`'s `sendValue`, can relay a pending message (TM → UlakMinter → `book.receiveFromMinter`) while `withdraw` is still on the stack. With the guard, that delivery fails and stays retryable; without it, the delivery executes. The impact is nil, because `withdraw` zeroes the balance before sending (CEI). `test_Reentrancy_ReceiveTokensCannotBeReenteredFromWithdraw` pins this only on the Native rail. New test: `test_MinterBook_ReceiveFromMinterCannotBeReenteredFromWithdraw`. |
| M14 | InvoiceBook.sol:346 | `nonReentrant` (refund) | survived | survived | Equivalent on the Minter rail: reverts at L347 before anything else. |
| M15 | KycGate.sol:23 | `onlyOwner` (setVerified) | killed | killed | |
| M16 | KycGate.sol:28 | `onlyOwner` (setVerifiedBatch) | **survived** | **killed** | No test called the batch as a non-owner. If the guard were dropped, anyone could self-KYC. `test_Kyc_Batch_OnlyOwner`. |

## 4. Halmos (symbolic)

File: `test/halmos/UlakHalmos.t.sol` in the scratch copy; the code is in §5.2.

Harness:
- Real `UlakGateway`, `UlakMinter` and `MockFiatTokenEip3009`. The mock checks the EIP-3009 window, nonce and payee, but no signature; signatures are covered by the fork tests on real Fuji USDC.
- Stubs: a Teleporter stub that accepts every send, a no-op nativeMinter etched at `0x02…01`, and a permissive book.
- The gateway holds 5 USDC of collateral, and `l1Releaser` is unset, as deployed.

| Check | Property | Result |
|---|---|---|
| `check_GatewayReleaseAlwaysRevertsWhileExitClosed` | (a) Any caller, any source chain, any origin, any raw message (0/32/65/128/160 bytes): `receiveTeleporterMessage` reverts and the gateway's USDC balance is unchanged. | **PASS** (7 paths) |
| `check_GatewayReleaseStructuredRevertsWhileExitClosed` | (a) Same, with a well-formed `(to, amount)` message. | **PASS** (4 paths) |
| `check_GatewayBalanceNeverDecreases` | (a) Every other external entry point (`pay`, `lockCollateral`, `setL1Releaser`, `setRequiredGasLimit`, the Ownable2Step functions, and any raw selector with 64 bytes of args), any caller and args: the gateway's balance never decreases, `totalReleasedUsdc6` stays 0, and `l1Releaser` can become non-zero only through the owner calling `setL1Releaser`. | **PASS** (71 paths). The first run gave a counterexample that was a harness bug: the "raw selector" branch can hit `setL1Releaser`'s selector `0x05056741` as the owner. The assertion was corrected; this is not a contract issue. |
| `check_GatewayReleaseOnlyFromReleaser` | (a) After `setL1Releaser(R)` for a symbolic R: a release succeeds **only if** `msg.sender == TELEPORTER && source == L1 && origin == R && 0 < amount ≤ locked`, and the locked total drops by exactly `amount`. | **PASS** (13 paths) |
| `check_PayNonceInjective` | (b) Two different `(invoiceId, seller, amount, salt)` tuples give different `payNonce` values (keccak modelled as injective, i.e. modulo hash collisions). | **PASS** |
| `check_PayRevertsWhenAnyBoundFieldChanges` | (b) A nonce computed for one tuple, submitted with any other tuple, makes `pay` revert, and `totalPaidUsdc6` is unchanged. | **PASS** (19 paths) |
| `check_PayConservesValue` | A successful `pay` requires `value ≥ 10,000` and moves exactly `value` from the buyer to the gateway, and `totalPaidUsdc6 += value`. | **PASS** |
| `check_MinterAcceptsOnlyTeleporterFujiGateway` | (c) `UlakMinter.receiveTeleporterMessage` succeeds only if `msg.sender == TELEPORTER && source == SOURCE_BLOCKCHAIN_ID && origin == gateway && amount > 0`; `totalMintedUsdc6` changes exactly when it succeeds. | **PASS** (12 paths) |
| `check_MinterRawMessage` | (c) Same source checks with raw symbolic message bytes (malformed messages included). | **PASS** (34 paths) |

Final run, on the `forge fmt`-formatted file: 9 passed, 0 failed, 25.7 s.

Non-vacuity check: the same harness was run against injected mutants. The gateway had `InvoiceNonceMismatch` and `NotTeleporter` disabled, and the minter had Gambit mutant 78 (`WrongOriginSender` disabled). The four expected checks then **FAILED**: `ReleaseOnlyFromReleaser`, `PayRevertsWhenAnyBoundFieldChanges`, and both minter checks. The properties therefore bite.

Limits:
- Dynamic `bytes` lengths are bounded to {0, 32, 65, 128, 160}.
- The Teleporter, nativeMinter and USDC signature check are stubs. The real TeleporterMessenger's own `receiverNonReentrant` and Warp verification are not modelled.
- The checks cover one transaction from the deployed state. They are not multi-transaction invariants; the Foundry invariant suites cover those.

## 5. Proposed new tests (copy into `contracts/test/` later; they need no RPC)

### 5.1 `contracts/test/ContractsDeep.t.sol`

17 tests, all passing on the unmodified sources. With them, the full non-fork suite is **123 passing, up from 106** (forge 1.5.1, with `test/halmos/UlakHalmos.t.sol` also compiled). Formatted with `forge fmt --check`.

They kill:
- Gambit 80 and 120;
- manual M8, M13 and M16;
- all 43 fork-only UlakGateway mutants (Run D);
- Gambit 6 without a fork.

They also pin these inventory gaps from inv-contracts.md:
- C-007 (validAfter in the future);
- C-019 and C-027 (`L1ReleaserSet`, `GasLimitSet` events);
- C-058 (`InvoiceCancelled`);
- C-057 (cancel when already Cancelled, or an unissued id);
- C-062 (`receiveTokens` / `payErc20` give `WrongRail` on the deployed Minter-rail book);
- C-083 (batch atomicity);
- CF-6 (no gas ceiling; documented as behaviour);
- CF-12 (release to `address(0)` reverts).

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

// son_rotus contracts-deep: tests that kill the Gambit survivors (docs/audit/contracts-deep.md).
// Local EVM only, no fork.

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {KycGate} from "../src/KycGate.sol";
import {IKycGate} from "../src/interfaces/IKycGate.sol";
import {InvoiceBook} from "../src/InvoiceBook.sol";
import {UlakMinter} from "../src/UlakMinter.sol";
import {MockNativeMinterPrecompile} from "./mocks/MockNativeMinterPrecompile.sol";
import {UlakGateway} from "../src/UlakGateway.sol";
import {IFiatTokenV2} from "../src/interfaces/IFiatTokenV2.sol";
import {ITeleporterMessenger} from "@teleporter/ITeleporterMessenger.sol";
import {MockFiatTokenEip3009} from "./mocks/MockFiatTokenEip3009.sol";
import {MockTeleporterMessenger} from "./mocks/MockTeleporterMessenger.sol";

/// Book stand-in that accepts any payment, zero included, so the minter's own guard is what
/// is tested (the real book also rejects zero, with an identically named error).
contract PermissiveBook {
    uint256 public calls;

    function receiveFromMinter(uint256, address, address) external payable {
        calls++;
    }
}

/// Plays both the book's minter and an invoice seller, and tries to re-enter
/// `receiveFromMinter` from `withdraw`'s value transfer. On the deployed L1 the same re-entry is
/// reachable by anyone: gateway messages allow any relayer, so a seller's `receive()` can relay a
/// pending message (TM -> UlakMinter -> book.receiveFromMinter) while `withdraw` is on the stack.
contract MinterRailReentrant {
    InvoiceBook public immutable book;
    address public immutable buyer;
    uint256 public invoiceId;
    bool public reentrySucceeded;
    bytes public reentryError;

    constructor(InvoiceBook book_, address buyer_) {
        book = book_;
        buyer = buyer_;
    }

    function createAndPay(uint128 amountUsdc6) external {
        invoiceId = book.createInvoice(amountUsdc6, bytes32("REENTRANT"));
        book.receiveFromMinter{value: uint256(amountUsdc6) * 1e12}(invoiceId, address(this), buyer);
    }

    function withdraw() external {
        book.withdraw();
    }

    receive() external payable {
        try book.receiveFromMinter{value: 1e12}(invoiceId, address(this), buyer) {
            reentrySucceeded = true;
        } catch (bytes memory err) {
            reentryError = err;
        }
    }
}

contract ContractsDeepTest is Test {
    address internal constant NATIVE_MINTER = 0x0200000000000000000000000000000000000001;
    bytes32 internal constant FUJI_C_ID =
        0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5;
    address internal constant TELEPORTER = 0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf;

    address internal owner = makeAddr("owner");
    address internal gateway = makeAddr("gateway");

    event OperatorSet(address indexed account, bool enabled);

    function setUp() public {
        vm.etch(NATIVE_MINTER, address(new MockNativeMinterPrecompile()).code);
        vm.deal(NATIVE_MINTER, 1e30);
    }

    /// Kills Gambit mutant 80 (UlakMinter.sol:100 `amountUsdc6 == 0` -> `false`): the minter
    /// must reject a zero-amount message itself, not rely on the book to do it.
    function test_Minter_RejectsZeroAmountOwnGuard() public {
        PermissiveBook pb = new PermissiveBook();
        UlakMinter m =
            new UlakMinter(owner, TELEPORTER, FUJI_C_ID, InvoiceBook(payable(address(pb))));
        vm.prank(owner);
        m.setGateway(gateway);
        MockNativeMinterPrecompile(NATIVE_MINTER).setEnabled(address(m), true);

        vm.expectRevert(UlakMinter.ZeroAmount.selector);
        vm.prank(TELEPORTER);
        m.receiveTeleporterMessage(
            FUJI_C_ID, gateway, abi.encode(uint256(1), address(1), address(2), uint256(0))
        );
        assertEq(pb.calls(), 0);
        assertEq(m.totalMintedUsdc6(), 0);
    }

    /// Kills Gambit mutant 120 (InvoiceBook.sol:230 `isOperator[account] = enabled` ->
    /// `= true`): an operator can be revoked.
    function test_Book_SetOperator_RevokeClearsFlag() public {
        KycGate kyc = new KycGate(owner);
        InvoiceBook book = new InvoiceBook(
            owner,
            IKycGate(address(kyc)),
            InvoiceBook.Rail.Minter,
            address(0),
            bytes32(0),
            address(0),
            IERC20(address(0)),
            0
        );
        address op = makeAddr("op");
        vm.startPrank(owner);
        vm.expectEmit(address(book));
        emit OperatorSet(op, true);
        book.setOperator(op, true);
        assertTrue(book.isOperator(op));
        vm.expectEmit(address(book));
        emit OperatorSet(op, false);
        book.setOperator(op, false);
        vm.stopPrank();
        assertFalse(book.isOperator(op));
    }
}

/// Gateway on a local EVM (MockFiatTokenEip3009: EIP-3009 window and nonce, no signature check;
/// MockTeleporterMessenger). Pins boundaries and events the fork suite does not assert, so the
/// gateway's behaviour is covered without an RPC.
contract ContractsDeepGatewayTest is Test {
    bytes32 internal constant FUJI_C_ID =
        0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5;
    bytes32 internal constant L1_ID =
        0x15bae24fa3f828b4b5ebe4f98692bd0d5117b2f5a8c55e198a27f44fb24523c3;

    address internal owner = makeAddr("owner");
    address internal buyer = makeAddr("buyer");
    address internal seller = makeAddr("seller");
    address internal releaser = makeAddr("l1Releaser");
    address internal minterL1 = makeAddr("minterL1");
    address internal bookL1 = makeAddr("bookL1");

    MockFiatTokenEip3009 internal usdc;
    MockTeleporterMessenger internal tm;
    UlakGateway internal gateway;

    event GasLimitSet(uint256 requiredGasLimit);
    event L1ReleaserSet(address indexed l1Releaser);
    event Released(address indexed to, uint256 amountUsdc6);

    function setUp() public {
        usdc = new MockFiatTokenEip3009();
        tm = new MockTeleporterMessenger();
        vm.expectEmit();
        emit GasLimitSet(260_000);
        gateway = new UlakGateway(
            owner,
            IFiatTokenV2(address(usdc)),
            ITeleporterMessenger(address(tm)),
            L1_ID,
            minterL1,
            bookL1,
            260_000
        );
        tm.setChainOf(address(gateway), FUJI_C_ID);
        usdc.mint(buyer, 100_000_000);
        vm.warp(1_000_000);
    }

    function _pay(uint256 value, bytes32 salt) internal returns (bytes32) {
        bytes32 nonce = gateway.payNonce(7, seller, value, salt);
        return gateway.pay(7, seller, salt, buyer, value, 0, block.timestamp + 1 hours, nonce, "");
    }

    /// Boundary of MIN_PAYMENT_USDC6 (Gateway L165): exactly 10,000 passes, 9,999 reverts.
    function test_Gateway_PayAtExactMinimum() public {
        vm.expectRevert(UlakGateway.BelowMinimumPayment.selector);
        this.payExternal(9_999, "a");
        _pay(10_000, "b");
        assertEq(gateway.totalPaidUsdc6(), 10_000);
        assertEq(usdc.balanceOf(address(gateway)), 10_000);
        assertEq(tm.messageCount(), 1);
    }

    function payExternal(uint256 value, bytes32 salt) external {
        _pay(value, salt);
    }

    /// C-007: an authorization that is not valid yet is refused by USDC and nothing is booked.
    function test_Gateway_PayRejectsNotYetValid() public {
        bytes32 nonce = gateway.payNonce(7, seller, 10_000, "c");
        vm.expectRevert("FiatTokenV2: authorization is not yet valid");
        gateway.pay(7, seller, "c", buyer, 10_000, block.timestamp, block.timestamp + 1, nonce, "");
        assertEq(gateway.totalPaidUsdc6(), 0);
    }

    /// C-026/C-027 + CF-6: floor is exactly MIN_REQUIRED_GAS, GasLimitSet is emitted, and there
    /// is no upper bound (documents CF-6; deployed contract is frozen).
    function test_Gateway_GasLimitFloorEventAndNoCeiling() public {
        vm.startPrank(owner);
        vm.expectRevert(UlakGateway.InvalidGasLimit.selector);
        gateway.setRequiredGasLimit(259_999);
        vm.expectEmit(address(gateway));
        emit GasLimitSet(260_000);
        gateway.setRequiredGasLimit(260_000);
        gateway.setRequiredGasLimit(type(uint256).max);
        vm.stopPrank();
        assertEq(gateway.requiredGasLimit(), type(uint256).max);
    }

    /// C-019 + release boundaries: L1ReleaserSet is emitted; releasing exactly the locked amount
    /// works, one more unit reverts ExceedsLocked; `to == address(0)` reverts in the token (CF-12).
    function test_Gateway_ReleaseExactlyLockedThenExceeds() public {
        _pay(2_500_000, "d");
        vm.expectEmit(address(gateway));
        emit L1ReleaserSet(releaser);
        vm.prank(owner);
        gateway.setL1Releaser(releaser);

        address to = makeAddr("to");
        vm.prank(address(tm));
        vm.expectRevert();
        gateway.receiveTeleporterMessage(L1_ID, releaser, abi.encode(address(0), uint256(1)));

        vm.expectEmit(address(gateway));
        emit Released(to, 2_500_000);
        vm.prank(address(tm));
        gateway.receiveTeleporterMessage(L1_ID, releaser, abi.encode(to, uint256(2_500_000)));
        assertEq(usdc.balanceOf(to), 2_500_000);
        assertEq(gateway.totalLockedUsdc6(), 0);

        vm.prank(address(tm));
        vm.expectRevert(UlakGateway.ExceedsLocked.selector);
        gateway.receiveTeleporterMessage(L1_ID, releaser, abi.encode(to, uint256(1)));
    }

    /// The only USDC exit, without a fork: ExitClosed first, then each source check in order,
    /// then ZeroAmount; a valid release moves funds and updates the books.
    function test_Gateway_ReleaseChecksLocal() public {
        _pay(1_000_000, "e");
        bytes memory m = abi.encode(makeAddr("to"), uint256(400_000));

        vm.prank(address(tm));
        vm.expectRevert(UlakGateway.ExitClosed.selector);
        gateway.receiveTeleporterMessage(L1_ID, releaser, m);

        vm.prank(owner);
        gateway.setL1Releaser(releaser);

        vm.expectRevert(UlakGateway.NotTeleporter.selector);
        gateway.receiveTeleporterMessage(L1_ID, releaser, m);
        vm.prank(address(tm));
        vm.expectRevert(UlakGateway.WrongSourceChain.selector);
        gateway.receiveTeleporterMessage(FUJI_C_ID, releaser, m);
        vm.prank(address(tm));
        vm.expectRevert(UlakGateway.WrongOriginSender.selector);
        gateway.receiveTeleporterMessage(L1_ID, owner, m);
        vm.prank(address(tm));
        vm.expectRevert(UlakGateway.ZeroAmount.selector);
        gateway.receiveTeleporterMessage(L1_ID, releaser, abi.encode(makeAddr("to"), uint256(0)));
        assertEq(usdc.balanceOf(address(gateway)), 1_000_000);

        vm.prank(address(tm));
        gateway.receiveTeleporterMessage(L1_ID, releaser, m);
        assertEq(gateway.totalReleasedUsdc6(), 400_000);
        assertEq(gateway.totalLockedUsdc6(), 600_000);
        assertEq(usdc.balanceOf(address(gateway)), 600_000);
        assertEq(usdc.balanceOf(makeAddr("to")), 400_000);
    }

    /// setL1Releaser: owner only, non-zero, once.
    function test_Gateway_SetL1ReleaserOnceOwnerNonZero() public {
        vm.expectRevert();
        gateway.setL1Releaser(releaser);
        vm.startPrank(owner);
        vm.expectRevert(UlakGateway.InvalidConfig.selector);
        gateway.setL1Releaser(address(0));
        gateway.setL1Releaser(releaser);
        assertEq(gateway.l1Releaser(), releaser);
        vm.expectRevert(UlakGateway.L1ReleaserAlreadySet.selector);
        gateway.setL1Releaser(owner);
        vm.stopPrank();
        vm.expectRevert();
        gateway.setRequiredGasLimit(300_000);
    }

    /// Collateral: zero refused, exact amount pulled and booked; locked = paid + collateral -
    /// released.
    function test_Gateway_CollateralAndLockedArithmetic() public {
        usdc.mint(owner, 3_000_000);
        vm.startPrank(owner);
        usdc.approve(address(gateway), type(uint256).max);
        vm.expectRevert(UlakGateway.ZeroAmount.selector);
        gateway.lockCollateral(0);
        gateway.lockCollateral(3_000_000);
        gateway.setL1Releaser(releaser);
        vm.stopPrank();
        assertEq(gateway.collateralUsdc6(), 3_000_000);
        assertEq(usdc.balanceOf(owner), 0);
        _pay(2_000_000, "f");
        vm.prank(address(tm));
        gateway.receiveTeleporterMessage(L1_ID, releaser, abi.encode(owner, uint256(1_000_000)));
        assertEq(gateway.totalLockedUsdc6(), 4_000_000);
        assertEq(usdc.balanceOf(address(gateway)), 4_000_000);
    }

    /// Kills Gambit mutant 6 without a fork (constructor `INVOICE_BOOK = invoiceBook_` deleted):
    /// the immutables and the nonce formula match the spec the frontend hashes.
    function test_Gateway_PayNonceSpecLocal() public view {
        assertEq(gateway.ULAK_MINTER(), minterL1);
        assertEq(gateway.INVOICE_BOOK(), bookL1);
        assertEq(gateway.L1_BLOCKCHAIN_ID(), L1_ID);
        assertEq(
            gateway.payNonce(7, seller, 10_000, "s"),
            keccak256(
                abi.encode(
                    keccak256("Ulak.Pay.oneway.v1"),
                    uint256(7),
                    seller,
                    uint256(10_000),
                    bytes32("s"),
                    L1_ID,
                    minterL1,
                    bookL1,
                    address(gateway)
                )
            )
        );
    }

    /// Nonce binding without a fork: a nonce for another amount is refused before USDC is called.
    function test_Gateway_PayNonceMismatchLocal() public {
        bytes32 nonce = gateway.payNonce(7, seller, 20_000, "g");
        vm.expectRevert(UlakGateway.InvoiceNonceMismatch.selector);
        gateway.pay(7, seller, "g", buyer, 10_000, 0, block.timestamp + 1, nonce, "");
        assertEq(usdc.balanceOf(buyer), 100_000_000);
    }
}

contract ContractsDeepBookTest is Test {
    address internal owner = makeAddr("owner");
    address internal seller = makeAddr("seller");
    KycGate internal kyc;
    InvoiceBook internal book;

    event InvoiceCancelled(uint256 indexed invoiceId);

    function setUp() public {
        kyc = new KycGate(owner);
        book = new InvoiceBook(
            owner,
            IKycGate(address(kyc)),
            InvoiceBook.Rail.Minter,
            address(0),
            bytes32(0),
            address(0),
            IERC20(address(0)),
            0
        );
        vm.prank(owner);
        kyc.setVerified(seller, true);
    }

    /// C-062: the other rails' entry points revert WrongRail on the deployed Minter-rail book.
    function test_MinterBook_OtherRailEntriesRevertWrongRail() public {
        vm.expectRevert(InvoiceBook.WrongRail.selector);
        book.receiveTokens(
            bytes32(0), address(0), address(0), abi.encode(uint256(1), seller, seller)
        );
        vm.expectRevert(InvoiceBook.WrongRail.selector);
        book.payErc20(1, seller, seller, 1);
    }

    /// C-056/C-057/C-058: cancel emits; an already Cancelled or unissued id cannot be cancelled.
    function test_MinterBook_CancelEventAndRepeat() public {
        vm.startPrank(seller);
        uint256 id = book.createInvoice(10_000, "x");
        vm.expectEmit(address(book));
        emit InvoiceCancelled(id);
        book.cancelInvoice(id);
        vm.expectRevert(InvoiceBook.NotOpen.selector);
        book.cancelInvoice(id);
        vm.expectRevert(InvoiceBook.NotSeller.selector);
        book.cancelInvoice(id + 1);
        vm.stopPrank();
    }

    /// Kills manual mutant M8 (InvoiceBook.sol:213, `onlyOwner` removed from setPayRouter).
    function test_Book_SetPayRouter_OnlyOwner() public {
        address stranger = makeAddr("stranger");
        vm.expectRevert(
            abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger)
        );
        vm.prank(stranger);
        book.setPayRouter(stranger);
        assertEq(book.payRouter(), address(0));
    }

    /// Kills manual mutant M16 (KycGate.sol:28, `onlyOwner` removed from setVerifiedBatch):
    /// nobody but the owner can verify accounts in bulk (self-KYC would let an unverified buyer
    /// or seller through InvoiceBook's checks).
    function test_Kyc_Batch_OnlyOwner() public {
        address stranger = makeAddr("stranger");
        address[] memory a = new address[](1);
        a[0] = stranger;
        vm.expectRevert(
            abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger)
        );
        vm.prank(stranger);
        kyc.setVerifiedBatch(a, true);
        assertFalse(kyc.isVerified(stranger));
    }

    /// Kills manual mutant M13 (InvoiceBook.sol:316, `nonReentrant` removed from
    /// receiveFromMinter): the Minter-rail analog of
    /// test_Reentrancy_ReceiveTokensCannotBeReenteredFromWithdraw.
    function test_MinterBook_ReceiveFromMinterCannotBeReenteredFromWithdraw() public {
        address buyer = makeAddr("buyer");
        MinterRailReentrant attacker = new MinterRailReentrant(book, buyer);
        vm.startPrank(owner);
        book.setMinter(address(attacker));
        kyc.setVerified(address(attacker), true);
        kyc.setVerified(buyer, true);
        vm.stopPrank();
        vm.deal(address(attacker), 12e18 + 1e12);
        attacker.createAndPay(12_000_000);
        assertEq(book.sellerBalanceUsdc6(address(attacker)), 12_000_000);

        attacker.withdraw();

        assertFalse(attacker.reentrySucceeded());
        assertEq(
            bytes4(attacker.reentryError()), ReentrancyGuard.ReentrancyGuardReentrantCall.selector
        );
        assertEq(book.refundCount(), 0);
    }

    /// C-083: a zero address in the middle of a batch reverts the whole batch.
    function test_Kyc_BatchIsAtomic() public {
        address[] memory a = new address[](3);
        a[0] = makeAddr("k1");
        a[2] = makeAddr("k3");
        vm.prank(owner);
        vm.expectRevert(KycGate.ZeroAddress.selector);
        kyc.setVerifiedBatch(a, true);
        assertFalse(kyc.isVerified(a[0]));
    }
}
```

### 5.2 `contracts/test/halmos/UlakHalmos.t.sol` (Halmos only; `forge test` ignores `check_*`)

Checked with the repo toolchain: it compiles under forge 1.5.1 (`forge build`), is `forge fmt`-clean, and `forge test` ignores it.

Run (from the repo root):

```sh
COPYFILE_DISABLE=1 tar -C contracts -cf - --exclude out --exclude cache . \
  | docker run -i --rm --platform linux/amd64 ghcr.io/a16z/halmos:0.3.3 sh -c \
    'mkdir /w && tar -xf - -C /w && cd /w && halmos --match-contract UlakHalmos --solver-timeout-assertion 0 --default-bytes-lengths 0,32,65,128,160'
```

`COPYFILE_DISABLE=1` stops macOS adding `._*` files, which break forge inside the container.

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

// son_rotus Halmos symbolic checks (scratch only). Run:
//   halmos --match-contract UlakHalmos --solver-timeout-assertion 0
import {Test} from "forge-std/Test.sol";
import {TeleporterMessageInput} from "@teleporter/ITeleporterMessenger.sol";
import {ITeleporterMessenger} from "@teleporter/ITeleporterMessenger.sol";
import {UlakGateway} from "../../src/UlakGateway.sol";
import {UlakMinter} from "../../src/UlakMinter.sol";
import {InvoiceBook} from "../../src/InvoiceBook.sol";
import {IFiatTokenV2} from "../../src/interfaces/IFiatTokenV2.sol";
import {MockFiatTokenEip3009} from "../mocks/MockFiatTokenEip3009.sol";

/// Teleporter stub: accepts every send and returns a fixed id.
contract StubTeleporter {
    function sendCrossChainMessage(TeleporterMessageInput calldata)
        external
        pure
        returns (bytes32)
    {
        return bytes32(uint256(1));
    }
}

/// nativeMinter precompile stub: does nothing (the minter is pre-funded with vm.deal).
contract StubNativeMinter {
    function mintNativeCoin(address, uint256) external {}
}

/// InvoiceBook stub: accepts any payment from anyone.
contract StubBook {
    uint256 public received;

    function receiveFromMinter(uint256, address, address) external payable {
        received += msg.value;
    }
}

contract UlakHalmosTest is Test {
    bytes32 internal constant L1_ID = keccak256("ulak-l1");
    bytes32 internal constant FUJI_ID = keccak256("fuji-c");
    address internal constant OWNER = address(0xA11CE);
    address internal constant BOOK = address(0xB00C);
    address internal constant MINTER_L1 = address(0x3141);
    address internal constant BUYER = address(0xB0B);
    address internal constant FUJI_GATEWAY = address(0x6A7E);

    MockFiatTokenEip3009 internal usdc;
    StubTeleporter internal tm;
    UlakGateway internal gateway;

    StubBook internal stubBook;
    address internal l1Tm;
    UlakMinter internal minter;

    function setUp() public {
        usdc = new MockFiatTokenEip3009();
        tm = new StubTeleporter();
        gateway = new UlakGateway(
            OWNER,
            IFiatTokenV2(address(usdc)),
            ITeleporterMessenger(address(tm)),
            L1_ID,
            MINTER_L1,
            BOOK,
            260_000
        );
        // Locked funds in the gateway: one collateral lock and a direct balance.
        usdc.mint(OWNER, 5_000_000);
        vm.prank(OWNER);
        usdc.approve(address(gateway), type(uint256).max);
        vm.prank(OWNER);
        gateway.lockCollateral(5_000_000);
        usdc.mint(BUYER, 100_000_000);

        // L1 side
        stubBook = new StubBook();
        l1Tm = address(new StubTeleporter());
        minter = new UlakMinter(OWNER, l1Tm, FUJI_ID, InvoiceBook(payable(address(stubBook))));
        vm.prank(OWNER);
        minter.setGateway(FUJI_GATEWAY);
        vm.etch(0x0200000000000000000000000000000000000001, address(new StubNativeMinter()).code);
        vm.deal(address(minter), type(uint128).max);
    }

    // ---------------------------------------------------------------- (a) gateway exit closed

    /// Any caller, any source, any origin, any message: the release path reverts while
    /// l1Releaser is unset, and the gateway's USDC balance does not move.
    function check_GatewayReleaseAlwaysRevertsWhileExitClosed(
        address caller,
        bytes32 src,
        address origin,
        bytes calldata message
    ) public {
        uint256 before = usdc.balanceOf(address(gateway));
        vm.prank(caller);
        (bool ok,) = address(gateway)
            .call(abi.encodeCall(gateway.receiveTeleporterMessage, (src, origin, message)));
        assert(!ok);
        assert(usdc.balanceOf(address(gateway)) == before);
    }

    /// Same, with a structured (to, amount) message, so the decode succeeds symbolically.
    function check_GatewayReleaseStructuredRevertsWhileExitClosed(
        address caller,
        bytes32 src,
        address origin,
        address to,
        uint256 amount
    ) public {
        vm.prank(caller);
        (bool ok,) = address(gateway)
            .call(
                abi.encodeCall(
                    gateway.receiveTeleporterMessage, (src, origin, abi.encode(to, amount))
                )
            );
        assert(!ok);
    }

    /// Every other external entry point, any caller, any args: the gateway's USDC balance never
    /// decreases and released stays 0.
    function check_GatewayBalanceNeverDecreases(
        uint8 which,
        address caller,
        uint256 u1,
        uint256 u2,
        uint256 u3,
        uint256 u4,
        address a1,
        address a2,
        bytes32 b1,
        bytes32 b2
    ) public {
        uint256 before = usdc.balanceOf(address(gateway));
        vm.prank(caller);
        bool ok;
        if (which == 0) {
            (ok,) = address(gateway)
                .call(abi.encodeCall(gateway.pay, (u1, a1, b1, a2, u2, u3, u4, b2, hex"")));
        } else if (which == 1) {
            (ok,) = address(gateway).call(abi.encodeCall(gateway.lockCollateral, (u1)));
        } else if (which == 2) {
            (ok,) = address(gateway).call(abi.encodeCall(gateway.setL1Releaser, (a1)));
        } else if (which == 3) {
            (ok,) = address(gateway).call(abi.encodeCall(gateway.setRequiredGasLimit, (u1)));
        } else if (which == 4) {
            (ok,) = address(gateway).call(abi.encodeCall(gateway.transferOwnership, (a1)));
        } else if (which == 5) {
            (ok,) = address(gateway).call(abi.encodeWithSignature("acceptOwnership()"));
        } else if (which == 6) {
            (ok,) = address(gateway).call(abi.encodeWithSignature("renounceOwnership()"));
        } else {
            // unknown selector: no fallback/receive
            (ok,) = address(gateway).call(abi.encodePacked(bytes4(b1), u1, u2));
            if (
                bytes4(b1) != gateway.pay.selector && bytes4(b1) != gateway.lockCollateral.selector
                    && bytes4(b1) != gateway.setL1Releaser.selector
                    && bytes4(b1) != gateway.setRequiredGasLimit.selector
                    && bytes4(b1) != gateway.transferOwnership.selector
                    && bytes4(b1) != bytes4(keccak256("acceptOwnership()"))
                    && bytes4(b1) != bytes4(keccak256("renounceOwnership()"))
                    && bytes4(b1) != gateway.receiveTeleporterMessage.selector
            ) {
                // only view functions may succeed
                assert(usdc.balanceOf(address(gateway)) == before);
            }
        }
        assert(usdc.balanceOf(address(gateway)) >= before);
        assert(gateway.totalReleasedUsdc6() == 0);
        // only the owner can open the exit (through setL1Releaser, typed or raw selector)
        if (gateway.l1Releaser() != address(0)) {
            assert(caller == OWNER);
            assert(which == 2 || bytes4(b1) == gateway.setL1Releaser.selector);
        }
    }

    /// With the releaser set to R: a release succeeds only from the gateway's Teleporter, from
    /// the L1, from R, for 0 < amount <= locked.
    function check_GatewayReleaseOnlyFromReleaser(
        address releaser,
        address caller,
        bytes32 src,
        address origin,
        address to,
        uint256 amount
    ) public {
        vm.assume(releaser != address(0));
        vm.prank(OWNER);
        gateway.setL1Releaser(releaser);
        uint256 lockedBefore = gateway.totalLockedUsdc6();
        vm.prank(caller);
        (bool ok,) = address(gateway)
            .call(
                abi.encodeCall(
                    gateway.receiveTeleporterMessage, (src, origin, abi.encode(to, amount))
                )
            );
        if (ok) {
            assert(caller == address(tm));
            assert(src == L1_ID);
            assert(origin == releaser);
            assert(amount > 0 && amount <= lockedBefore);
            assert(gateway.totalLockedUsdc6() == lockedBefore - amount);
        }
    }

    // ---------------------------------------------------------------- (b) nonce binding

    /// Different (invoiceId, seller, amount, salt) => different nonce (keccak modelled as
    /// injective by halmos, i.e. modulo hash collisions).
    function check_PayNonceInjective(
        uint256 id1,
        address s1,
        uint256 v1,
        bytes32 salt1,
        uint256 id2,
        address s2,
        uint256 v2,
        bytes32 salt2
    ) public view {
        vm.assume(id1 != id2 || s1 != s2 || v1 != v2 || salt1 != salt2);
        assert(gateway.payNonce(id1, s1, v1, salt1) != gateway.payNonce(id2, s2, v2, salt2));
    }

    /// pay() with a nonce computed for one tuple and any other tuple reverts, and nothing moves.
    function check_PayRevertsWhenAnyBoundFieldChanges(
        uint256 id1,
        address s1,
        uint256 v1,
        bytes32 salt1,
        uint256 id2,
        address s2,
        uint256 v2,
        bytes32 salt2,
        address caller
    ) public {
        vm.assume(id1 != id2 || s1 != s2 || v1 != v2 || salt1 != salt2);
        bytes32 nonce = gateway.payNonce(id1, s1, v1, salt1);
        uint256 paidBefore = gateway.totalPaidUsdc6();
        vm.prank(caller);
        (bool ok,) = address(gateway)
            .call(
                abi.encodeCall(
                    gateway.pay, (id2, s2, salt2, BUYER, v2, 0, type(uint256).max, nonce, hex"")
                )
            );
        assert(!ok);
        assert(gateway.totalPaidUsdc6() == paidBefore);
    }

    /// A successful pay moves exactly `value` from `from` into the gateway and books it.
    function check_PayConservesValue(
        uint256 id,
        address seller,
        bytes32 salt,
        uint256 value,
        address caller
    ) public {
        bytes32 nonce = gateway.payNonce(id, seller, value, salt);
        uint256 g0 = usdc.balanceOf(address(gateway));
        uint256 b0 = usdc.balanceOf(BUYER);
        uint256 p0 = gateway.totalPaidUsdc6();
        vm.prank(caller);
        (bool ok,) = address(gateway)
            .call(
                abi.encodeCall(
                    gateway.pay,
                    (id, seller, salt, BUYER, value, 0, type(uint256).max, nonce, hex"")
                )
            );
        if (ok) {
            assert(value >= 10_000);
            assert(usdc.balanceOf(address(gateway)) == g0 + value);
            assert(usdc.balanceOf(BUYER) == b0 - value);
            assert(gateway.totalPaidUsdc6() == p0 + value);
        }
    }

    // ---------------------------------------------------------------- (c) minter source checks

    function check_MinterAcceptsOnlyTeleporterFujiGateway(
        address caller,
        bytes32 src,
        address origin,
        uint256 invoiceId,
        address seller,
        address buyer,
        uint256 amount
    ) public {
        uint256 mintedBefore = minter.totalMintedUsdc6();
        vm.prank(caller);
        (bool ok,) = address(minter)
            .call(
                abi.encodeCall(
                    minter.receiveTeleporterMessage,
                    (src, origin, abi.encode(invoiceId, seller, buyer, amount))
                )
            );
        if (ok) {
            assert(caller == l1Tm);
            assert(src == FUJI_ID);
            assert(origin == FUJI_GATEWAY);
            assert(amount > 0);
            assert(minter.totalMintedUsdc6() == mintedBefore + amount);
        } else {
            assert(minter.totalMintedUsdc6() == mintedBefore);
        }
    }

    /// Raw symbolic message bytes (malformed included).
    function check_MinterRawMessage(
        address caller,
        bytes32 src,
        address origin,
        bytes calldata message
    ) public {
        vm.prank(caller);
        (bool ok,) = address(minter)
            .call(abi.encodeCall(minter.receiveTeleporterMessage, (src, origin, message)));
        if (ok) {
            assert(caller == l1Tm);
            assert(src == FUJI_ID);
            assert(origin == FUJI_GATEWAY);
        }
    }
}
```

## 6. Candidate findings

| ID | Sev | Finding | Evidence | Action (contracts frozen) |
|---|---|---|---|---|
| CD-1 | **P2** (assurance gap). Rated above inv-contracts CF-8 (P3) because it covers the only USDC exit and the nonce check, and because a run without RPC currently passes with those checks deleted. | UlakGateway's tests are almost all **fork** tests. Without `UlakGateway.fork.t.sol` and `OneWayIntegration.fork.t.sol`, 43 of 61 mutants survive (score 29.5%), including every auth check on the only USDC exit (`ExitClosed`, `NotTeleporter`, `WrongSourceChain`, `WrongOriginSender`, `ExceedsLocked`; L217-224) and the nonce check (L166). The fork tests need an RPC: the default is the public Fuji RPC, or `FUJI_RPC_URL`. The repo has no contracts CI (only `submission-check.yml`), and the son_rotus deep profile runs `--no-match-path 'test/*.fork.t.sol'`. A run without RPC therefore says nothing about the gateway. The code itself is correct: all 61 mutants are killed by the fork suite, and Halmos (a) and (b) pass. | §3.2 Run C, §3.3 | Add `ContractsDeepGatewayTest` (§5.1), which kills all 61 locally (Run D). |
| CD-2 | P3 | UlakMinter's own `ZeroAmount` guard (L100) is untested: the book reverts with an identically named error, so the existing test cannot tell the two apart (Gambit 80). | §3.3 | `test_Minter_RejectsZeroAmountOwnGuard` |
| CD-3 | P3 | `KycGate.setVerifiedBatch` has no non-owner test (M16). The deployed code has `onlyOwner` (KycGate.sol:28), so there is no bug, but this guard decides who can pay and be paid. | §3.4 | `test_Kyc_Batch_OnlyOwner` |
| CD-4 | P3 | `InvoiceBook.setOperator` revoke (Gambit 120) and `setPayRouter` non-owner (M8) are untested. Both are dead on the deployed Minter rail (CF-11), so there is no runtime impact. | §3.3, §3.4 | `test_Book_SetOperator_RevokeClearsFlag`, `test_Book_SetPayRouter_OnlyOwner` |
| CD-4b | P3 | `receiveFromMinter`'s `nonReentrant` is untested on the Minter rail (M13). Re-entry from a seller's `withdraw` is reachable on L1 through a permissionless relay. The guard holds, and `withdraw` is CEI, so there is no loss. | §3.4 | `test_MinterBook_ReceiveFromMinterCannotBeReenteredFromWithdraw` |
| CD-5 | P3 (informational, accepted) | Four `nonReentrant` modifiers (Gateway `pay`, `lockCollateral`, `receiveTeleporterMessage`; Book `refund`) can be removed with no observable change, because every callee on the deployed path is trusted and has no callback: FiatToken, TeleporterMessenger, `view` KycGate. They are defence in depth. No test is proposed; a killing test would need a malicious USDC, which the immutable `USDC` cannot be. | §3.4 M2, M5, M6, M14 | Document only. |
| CD-6 | P3 (process) | Aderyn is retired upstream (repo archived, binaries withdrawn). Future runs must build v0.6.8 from source with its pinned nightly. Its two "High" results are a false positive (A-2) and the already-known CF-1 (A-1). | §1, §2 | TOOLS.md: note the tool status. |

No P0 or P1 contract issue was found by these tools. Halmos found no counterexample to the three requested properties (gateway exit closed and releaser-only, nonce binding, minter source checks) within the stated bounds. The only P1 money issue in the contracts remains CF-1 (frozen refund queue), which was already known.

## 7. Reproduce (scratch paths are session-local)
- Gambit config: one entry per contract with `"filename": "<abs>/src/X.sol"`, `"contract": "X"`, `"solc": <solc-0.8.25>`, `"solc_evm_version": "shanghai"`, `"solc_optimize": true`, `"solc_allow_paths": ["<abs root>"]`, and the `foundry.toml` remappings with **absolute** targets. Do **not** set `solc_base_path`: with it, solc cannot resolve the absolute remap targets. Run `gambit mutate --json gambit.json`.
- Runner: copy `mutants/<id>/src/X.sol` over `src/X.sol` in a worker copy, run `forge test --fail-fast`, then restore the original. Use 4 workers, each with its own `out/` and `cache/`.
