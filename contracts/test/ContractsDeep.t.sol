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
