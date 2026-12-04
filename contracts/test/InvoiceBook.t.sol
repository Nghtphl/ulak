// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SendTokensInput} from "@ictt/interfaces/ITokenTransferrer.sol";
import {KycGate} from "../src/KycGate.sol";
import {IKycGate} from "../src/interfaces/IKycGate.sol";
import {InvoiceBook} from "../src/InvoiceBook.sol";
import {MockNativeTokenRemote} from "./mocks/MockNativeTokenRemote.sol";
import {ReentrantSeller} from "./mocks/ReentrantSeller.sol";

/// @notice InvoiceBook on the native rail (Ulak L1). The ICTT NativeTokenRemote is a mock
/// (see mocks/MockNativeTokenRemote.sol); everything else is the real contract.
contract InvoiceBookTest is Test {
    // Fuji C-Chain blockchain ID, read from the Warp precompile
    // (0x0200000000000000000000000000000000000005).getBlockchainID() on Fuji.
    bytes32 internal constant HOME_ID =
        0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5;
    uint256 internal constant SCALE = 1e12;
    uint256 internal constant REFUND_GAS = 250_000;

    KycGate internal kyc;
    MockNativeTokenRemote internal remote;
    InvoiceBook internal book;

    address internal owner = makeAddr("owner");
    address internal tokenHome = makeAddr("tokenHome");
    address internal router = makeAddr("payRouter");
    address internal treasury = makeAddr("treasury");
    address internal operator = makeAddr("operator");
    address internal seller = makeAddr("seller");
    address internal otherSeller = makeAddr("otherSeller");
    address internal buyer = makeAddr("buyer");
    address internal unverifiedBuyer = makeAddr("unverifiedBuyer");

    function setUp() public {
        kyc = new KycGate(owner);
        remote = new MockNativeTokenRemote();
        book = new InvoiceBook(
            owner,
            IKycGate(address(kyc)),
            InvoiceBook.Rail.Native,
            address(remote),
            HOME_ID,
            tokenHome,
            IERC20(address(0)),
            REFUND_GAS
        );
        vm.startPrank(owner);
        book.setPayRouter(router);
        book.setOperator(operator, true);
        kyc.setVerified(seller, true);
        kyc.setVerified(otherSeller, true);
        kyc.setVerified(buyer, true);
        vm.stopPrank();
    }

    // ---- helpers -----------------------------------------------------------------------

    function _invoice(uint128 amountUsdc6) internal returns (uint256 id) {
        vm.prank(seller);
        id = book.createInvoice(amountUsdc6, bytes32("INV-1"));
    }

    /// @dev What NativeTokenRemote does after minting: call receiveTokens with msg.value.
    function _pay(uint256 invoiceId, address seller_, address buyer_, uint256 usdc6) internal {
        uint256 value = usdc6 * SCALE;
        vm.deal(address(remote), value);
        vm.prank(address(remote));
        book.receiveTokens{value: value}(
            HOME_ID, tokenHome, router, abi.encode(invoiceId, seller_, buyer_)
        );
    }

    function _assertSolvent() internal view {
        uint256 owed;
        for (uint256 i = 0; i < book.refundCount(); ++i) {
            InvoiceBook.Refund memory r = book.getRefund(i);
            if (!r.done) owed += r.amountUsdc6;
        }
        owed += book.sellerBalanceUsdc6(seller) + book.sellerBalanceUsdc6(otherSeller);
        assertEq(address(book).balance, owed * SCALE, "book balance != seller credit + refunds");
    }

    // ---- admin -------------------------------------------------------------------------

    function test_RevertWhen_ZeroKycGate() public {
        vm.expectRevert(InvoiceBook.InvalidConfig.selector);
        new InvoiceBook(
            owner,
            IKycGate(address(0)),
            InvoiceBook.Rail.Native,
            address(remote),
            HOME_ID,
            tokenHome,
            IERC20(address(0)),
            REFUND_GAS
        );
    }

    function test_RevertWhen_SetPayRouterZero() public {
        InvoiceBook fresh = new InvoiceBook(
            owner,
            IKycGate(address(kyc)),
            InvoiceBook.Rail.Native,
            address(remote),
            HOME_ID,
            tokenHome,
            IERC20(address(0)),
            REFUND_GAS
        );
        vm.prank(owner);
        vm.expectRevert(InvoiceBook.InvalidConfig.selector);
        fresh.setPayRouter(address(0));
    }

    function test_SetRefundRequiredGasLimit() public {
        vm.expectEmit(address(book));
        emit InvoiceBook.RefundRequiredGasLimitSet(300_000);
        vm.prank(owner);
        book.setRefundRequiredGasLimit(300_000);
        assertEq(book.refundRequiredGasLimit(), 300_000);

        vm.prank(owner);
        vm.expectRevert(InvoiceBook.InvalidConfig.selector);
        book.setRefundRequiredGasLimit(0);

        vm.prank(seller);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, seller));
        book.setRefundRequiredGasLimit(1);
    }

    // ---- invoices ----------------------------------------------------------------------

    function test_CreateInvoice() public {
        vm.expectEmit(address(book));
        emit InvoiceBook.InvoiceCreated(1, seller, 12_000_000, bytes32("INV-1"));
        uint256 id = _invoice(12_000_000);
        assertEq(id, 1, "ids start at 1");
        InvoiceBook.Invoice memory inv = book.getInvoice(id);
        assertEq(inv.seller, seller);
        assertEq(uint8(inv.status), uint8(InvoiceBook.Status.Open));
        assertEq(inv.amountUsdc6, 12_000_000);
        assertEq(inv.paidUsdc6, 0);
    }

    function test_RevertWhen_UnverifiedSellerCreatesInvoice() public {
        address stranger = makeAddr("stranger");
        vm.expectRevert(abi.encodeWithSelector(InvoiceBook.NotVerified.selector, stranger));
        vm.prank(stranger);
        book.createInvoice(1_000_000, bytes32(0));
    }

    function test_RevertWhen_ZeroAmountInvoice() public {
        vm.expectRevert(InvoiceBook.BelowMinimumInvoice.selector);
        vm.prank(seller);
        book.createInvoice(0, bytes32(0));
    }

    /// @dev N-2: invoices below PayRouter's minimum payment (0.01 USDC) are rejected.
    function test_RevertWhen_InvoiceBelowMinimum() public {
        vm.expectRevert(InvoiceBook.BelowMinimumInvoice.selector);
        vm.prank(seller);
        book.createInvoice(9_999, bytes32(0));

        vm.prank(seller);
        uint256 id = book.createInvoice(10_000, bytes32(0));
        assertEq(book.getInvoice(id).amountUsdc6, 10_000);
        assertEq(book.MIN_INVOICE_USDC6(), 10_000);
    }

    function test_CancelInvoice() public {
        uint256 id = _invoice(12_000_000);
        vm.prank(otherSeller);
        vm.expectRevert(InvoiceBook.NotSeller.selector);
        book.cancelInvoice(id);

        vm.prank(seller);
        book.cancelInvoice(id);
        assertEq(uint8(book.getInvoice(id).status), uint8(InvoiceBook.Status.Cancelled));
    }

    function test_RevertWhen_CancelPartiallyPaid() public {
        uint256 id = _invoice(12_000_000);
        _pay(id, seller, buyer, 7_000_000);
        vm.prank(seller);
        vm.expectRevert(InvoiceBook.NotOpen.selector);
        book.cancelInvoice(id);
    }

    // ---- 6 / 18 decimals ---------------------------------------------------------------

    function test_Decimals_NativeInIsScaledDownTo6() public {
        uint256 id = _invoice(12_000_000);
        _pay(id, seller, buyer, 7_000_000); // msg.value = 7e18
        assertEq(book.getInvoice(id).paidUsdc6, 7_000_000);
        assertEq(book.sellerBalanceUsdc6(seller), 7_000_000);
        assertEq(address(book).balance, 7e18);
    }

    function test_Decimals_WithdrawPaysExactly1e12PerUnit() public {
        uint256 id = _invoice(12_000_000);
        _pay(id, seller, buyer, 7_000_000);
        vm.prank(seller);
        book.withdraw();
        assertEq(seller.balance, 7e18);
        assertEq(address(book).balance, 0);
    }

    function test_RevertWhen_ValueNotWholeUsdcUnit() public {
        uint256 id = _invoice(12_000_000);
        uint256 value = 7e18 + 1;
        vm.deal(address(remote), value);
        vm.prank(address(remote));
        vm.expectRevert(InvoiceBook.NotWholeUsdcUnit.selector);
        book.receiveTokens{value: value}(HOME_ID, tokenHome, router, abi.encode(id, seller, buyer));
    }

    function test_RevertWhen_ZeroValue() public {
        uint256 id = _invoice(12_000_000);
        vm.prank(address(remote));
        vm.expectRevert(InvoiceBook.ZeroAmount.selector);
        book.receiveTokens(HOME_ID, tokenHome, router, abi.encode(id, seller, buyer));
    }

    // ---- partial, full, over -----------------------------------------------------------

    function test_PartialThenFullPayment() public {
        uint256 id = _invoice(12_000_000);

        vm.expectEmit(address(book));
        emit InvoiceBook.PaymentApplied(
            id, buyer, seller, 7_000_000, 7_000_000, InvoiceBook.Status.Partial
        );
        _pay(id, seller, buyer, 7_000_000);
        assertEq(uint8(book.getInvoice(id).status), uint8(InvoiceBook.Status.Partial));

        vm.expectEmit(address(book));
        emit InvoiceBook.PaymentApplied(
            id, buyer, seller, 5_000_000, 12_000_000, InvoiceBook.Status.Paid
        );
        _pay(id, seller, buyer, 5_000_000);

        InvoiceBook.Invoice memory inv = book.getInvoice(id);
        assertEq(uint8(inv.status), uint8(InvoiceBook.Status.Paid));
        assertEq(inv.paidUsdc6, 12_000_000);
        assertEq(book.sellerBalanceUsdc6(seller), 12_000_000);
        assertEq(book.refundCount(), 0);
        _assertSolvent();
    }

    function test_FullPaymentInOne() public {
        uint256 id = _invoice(12_000_000);
        _pay(id, seller, buyer, 12_000_000);
        assertEq(uint8(book.getInvoice(id).status), uint8(InvoiceBook.Status.Paid));
        assertEq(book.refundCount(), 0);
    }

    function test_Overpayment_QueuesExcess() public {
        uint256 id = _invoice(12_000_000);
        _pay(id, seller, buyer, 7_000_000);

        vm.expectEmit(address(book));
        emit InvoiceBook.RefundQueued(0, buyer, id, 3_000_000, InvoiceBook.RefundReason.Overpayment);
        _pay(id, seller, buyer, 8_000_000);

        assertEq(uint8(book.getInvoice(id).status), uint8(InvoiceBook.Status.Paid));
        assertEq(book.getInvoice(id).paidUsdc6, 12_000_000);
        assertEq(book.sellerBalanceUsdc6(seller), 12_000_000);
        InvoiceBook.Refund memory r = book.getRefund(0);
        assertEq(r.buyer, buyer);
        assertEq(r.amountUsdc6, 3_000_000);
        assertEq(uint8(r.reason), uint8(InvoiceBook.RefundReason.Overpayment));
        _assertSolvent();
    }

    // ---- business errors go to the refund queue, never revert --------------------------

    function test_UnverifiedBuyer_QueuesFullAmount() public {
        uint256 id = _invoice(12_000_000);
        vm.expectEmit(address(book));
        emit InvoiceBook.RefundQueued(
            0, unverifiedBuyer, id, 7_000_000, InvoiceBook.RefundReason.BuyerNotVerified
        );
        _pay(id, seller, unverifiedBuyer, 7_000_000);

        assertEq(uint8(book.getInvoice(id).status), uint8(InvoiceBook.Status.Open));
        assertEq(book.sellerBalanceUsdc6(seller), 0);
        assertEq(book.getRefund(0).amountUsdc6, 7_000_000);
        _assertSolvent();
    }

    function test_PaidInvoice_QueuesRefund() public {
        uint256 id = _invoice(12_000_000);
        _pay(id, seller, buyer, 12_000_000);
        _pay(id, seller, buyer, 1_000_000);
        assertEq(book.getRefund(0).amountUsdc6, 1_000_000);
        assertEq(uint8(book.getRefund(0).reason), uint8(InvoiceBook.RefundReason.InvalidInvoice));
        assertEq(book.sellerBalanceUsdc6(seller), 12_000_000);
        _assertSolvent();
    }

    function test_CancelledInvoice_QueuesRefund() public {
        uint256 id = _invoice(12_000_000);
        vm.prank(seller);
        book.cancelInvoice(id);
        _pay(id, seller, buyer, 7_000_000);
        assertEq(uint8(book.getRefund(0).reason), uint8(InvoiceBook.RefundReason.InvalidInvoice));
        assertEq(book.sellerBalanceUsdc6(seller), 0);
        _assertSolvent();
    }

    function test_WrongSeller_QueuesRefund() public {
        uint256 id = _invoice(12_000_000);
        _pay(id, otherSeller, buyer, 7_000_000);
        assertEq(uint8(book.getRefund(0).reason), uint8(InvoiceBook.RefundReason.InvalidInvoice));
        assertEq(uint8(book.getInvoice(id).status), uint8(InvoiceBook.Status.Open));
        assertEq(book.sellerBalanceUsdc6(otherSeller), 0);
        _assertSolvent();
    }

    /// @dev L-2: the seller's KYC is revoked after the invoice was issued.
    function test_RevokedSeller_QueuesRefund() public {
        uint256 id = _invoice(12_000_000);
        vm.prank(owner);
        kyc.setVerified(seller, false);

        vm.expectEmit(address(book));
        emit InvoiceBook.RefundQueued(
            0, buyer, id, 7_000_000, InvoiceBook.RefundReason.SellerNotVerified
        );
        _pay(id, seller, buyer, 7_000_000);

        assertEq(uint8(book.getInvoice(id).status), uint8(InvoiceBook.Status.Open));
        assertEq(book.sellerBalanceUsdc6(seller), 0);
        assertEq(book.getRefund(0).amountUsdc6, 7_000_000);
        _assertSolvent();
    }

    /// @dev Regression for a gap in the design draft: an id that was never issued has
    /// seller == address(0), so a payload with seller == address(0) used to "match" it.
    function test_UnissuedInvoiceWithZeroSeller_QueuesRefund() public {
        _pay(999, address(0), buyer, 7_000_000);
        assertEq(uint8(book.getRefund(0).reason), uint8(InvoiceBook.RefundReason.InvalidInvoice));
        assertEq(book.getInvoice(999).paidUsdc6, 0);
        assertEq(book.sellerBalanceUsdc6(address(0)), 0);
        assertEq(address(book).balance, 7e18);
    }

    function test_HugeInvoiceId_DoesNotRevert() public {
        _pay(type(uint256).max, seller, buyer, 1_000_000);
        assertEq(book.getRefund(0).invoiceId, type(uint64).max);
    }

    // ---- receiveTokens source checks (these do revert: the payment is not genuine) -----

    function test_RevertWhen_CallerIsNotRemote() public {
        uint256 id = _invoice(12_000_000);
        vm.deal(address(this), 1e18);
        vm.expectRevert(InvoiceBook.OnlyRemote.selector);
        book.receiveTokens{value: 1e18}(HOME_ID, tokenHome, router, abi.encode(id, seller, buyer));
    }

    function test_RevertWhen_WrongSourceChain() public {
        vm.deal(address(remote), 1e18);
        vm.prank(address(remote));
        vm.expectRevert(InvoiceBook.WrongSourceChain.selector);
        book.receiveTokens{value: 1e18}(bytes32(uint256(1)), tokenHome, router, "");
    }

    function test_RevertWhen_WrongTokenHome() public {
        vm.deal(address(remote), 1e18);
        vm.prank(address(remote));
        vm.expectRevert(InvoiceBook.WrongTokenHome.selector);
        book.receiveTokens{value: 1e18}(HOME_ID, makeAddr("fakeHome"), router, "");
    }

    function test_RevertWhen_WrongRouter() public {
        vm.deal(address(remote), 1e18);
        vm.prank(address(remote));
        vm.expectRevert(InvoiceBook.WrongRouter.selector);
        book.receiveTokens{value: 1e18}(HOME_ID, tokenHome, makeAddr("fakeRouter"), "");
    }

    function test_RevertWhen_RouterNotSetYet() public {
        InvoiceBook fresh = new InvoiceBook(
            owner,
            IKycGate(address(kyc)),
            InvoiceBook.Rail.Native,
            address(remote),
            HOME_ID,
            tokenHome,
            IERC20(address(0)),
            REFUND_GAS
        );
        vm.deal(address(remote), 1e18);
        vm.prank(address(remote));
        vm.expectRevert(InvoiceBook.WrongRouter.selector);
        fresh.receiveTokens{value: 1e18}(HOME_ID, tokenHome, address(0), "");
    }

    function test_RevertWhen_Erc20EntryOnNativeRail() public {
        vm.prank(router);
        vm.expectRevert(InvoiceBook.WrongRail.selector);
        book.payErc20(1, seller, buyer, 1_000_000);
    }

    /// @dev Through the ICTT-like path: a failed source check reverts receiveTokens and the
    /// remote sends the funds to the fallback recipient (the treasury) without data.
    function test_ViaRemote_RevertGoesToFallbackRecipient() public {
        uint256 id = _invoice(12_000_000);
        vm.deal(address(remote), 7e18);
        bool ok = remote.deliver(
            HOME_ID,
            tokenHome,
            makeAddr("fakeRouter"),
            address(book),
            abi.encode(id, seller, buyer),
            300_000,
            treasury,
            7e18
        );
        assertFalse(ok);
        assertEq(treasury.balance, 7e18);
        assertEq(address(book).balance, 0);
    }

    function test_ViaRemote_Success() public {
        uint256 id = _invoice(12_000_000);
        vm.deal(address(remote), 7e18);
        bool ok = remote.deliver(
            HOME_ID,
            tokenHome,
            router,
            address(book),
            abi.encode(id, seller, buyer),
            300_000,
            treasury,
            7e18
        );
        assertTrue(ok);
        assertEq(book.getInvoice(id).paidUsdc6, 7_000_000);
        assertEq(treasury.balance, 0);
    }

    // ---- refunds -----------------------------------------------------------------------

    function test_Refund_BridgesBackToBuyerOnCChain() public {
        uint256 id = _invoice(12_000_000);
        _pay(id, seller, unverifiedBuyer, 7_000_000);

        vm.expectEmit(address(book));
        emit InvoiceBook.RefundSent(0, unverifiedBuyer, 7_000_000);
        vm.prank(operator);
        book.refund(0);

        assertEq(remote.sendCount(), 1);
        assertEq(remote.lastSendValue(), 7e18, "refund is amountUsdc6 * 1e12");
        SendTokensInput memory input = remote.lastSendInput();
        assertEq(input.destinationBlockchainID, HOME_ID);
        assertEq(input.destinationTokenTransferrerAddress, tokenHome);
        assertEq(input.recipient, unverifiedBuyer, "to the buyer's C-Chain address");
        assertEq(input.primaryFeeTokenAddress, address(0));
        assertEq(input.primaryFee, 0);
        assertEq(input.secondaryFee, 0);
        assertEq(input.requiredGasLimit, REFUND_GAS);
        assertEq(input.multiHopFallback, address(0));
        assertTrue(book.getRefund(0).done);
        assertEq(address(book).balance, 0);
        _assertSolvent();
    }

    function test_RevertWhen_RefundTwice() public {
        _pay(1, seller, unverifiedBuyer, 7_000_000);
        vm.startPrank(operator);
        book.refund(0);
        vm.expectRevert(InvoiceBook.RefundDone.selector);
        book.refund(0);
        vm.stopPrank();
    }

    function test_RevertWhen_RefundByNonOperator() public {
        _pay(1, seller, unverifiedBuyer, 7_000_000);
        vm.prank(seller);
        vm.expectRevert(InvoiceBook.NotOperator.selector);
        book.refund(0);
    }

    function test_RevertWhen_RefundBridgeFails_RefundStaysPending() public {
        _pay(1, seller, unverifiedBuyer, 7_000_000);
        remote.setRevertOnSend(true);
        vm.prank(operator);
        vm.expectRevert("MockNativeTokenRemote: send reverted");
        book.refund(0);
        assertFalse(book.getRefund(0).done);
        assertEq(address(book).balance, 7e18);
    }

    // ---- withdraw + reentrancy ---------------------------------------------------------

    function test_RevertWhen_NothingToWithdraw() public {
        vm.prank(seller);
        vm.expectRevert(InvoiceBook.NothingToWithdraw.selector);
        book.withdraw();
    }

    function test_Reentrancy_WithdrawCannotBeReentered() public {
        ReentrantSeller attacker = new ReentrantSeller(book);
        vm.prank(owner);
        kyc.setVerified(address(attacker), true);
        uint256 id = attacker.createInvoice(12_000_000);
        _pay(id, address(attacker), buyer, 12_000_000);
        // A second invoice of the attacker keeps funds in the book worth stealing.
        uint256 id2 = attacker.createInvoice(5_000_000);
        _pay(id2, address(attacker), buyer, 5_000_000);

        attacker.withdraw();

        assertEq(attacker.reentryAttempts(), 1);
        assertFalse(attacker.reentrySucceeded());
        assertEq(
            bytes4(attacker.reentryError()), ReentrancyGuard.ReentrancyGuardReentrantCall.selector
        );
        assertEq(address(attacker).balance, 17e18, "paid exactly once");
        assertEq(address(book).balance, 0);
    }

    function test_Reentrancy_ReceiveTokensCannotBeReenteredFromWithdraw() public {
        ReentrantSeller attacker = new ReentrantSeller(book);
        attacker.setReenterReceiveTokens(true);
        vm.prank(owner);
        kyc.setVerified(address(attacker), true);
        uint256 id = attacker.createInvoice(12_000_000);
        _pay(id, address(attacker), buyer, 12_000_000);

        attacker.withdraw();

        assertFalse(attacker.reentrySucceeded());
        assertEq(
            bytes4(attacker.reentryError()), ReentrancyGuard.ReentrancyGuardReentrantCall.selector
        );
    }

    // ---- admin -------------------------------------------------------------------------

    function test_RevertWhen_SetPayRouterTwice() public {
        vm.prank(owner);
        vm.expectRevert(InvoiceBook.PayRouterAlreadySet.selector);
        book.setPayRouter(makeAddr("newRouter"));
    }

    function test_RevertWhen_AdminByNonOwner() public {
        vm.startPrank(seller);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, seller));
        book.setOperator(seller, true);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, seller));
        book.setRefundRequiredGasLimit(1);
        vm.stopPrank();
    }

    function test_RevertWhen_InvalidNativeConfig() public {
        vm.expectRevert(InvoiceBook.InvalidConfig.selector);
        new InvoiceBook(
            owner,
            IKycGate(address(kyc)),
            InvoiceBook.Rail.Native,
            address(remote),
            bytes32(0),
            tokenHome,
            IERC20(address(0)),
            REFUND_GAS
        );
    }

    // ---- fuzz --------------------------------------------------------------------------

    /// @dev Money is conserved: every unit that arrives is either credited to the seller or
    /// queued for refund, and the invoice is never paid beyond its total.
    function testFuzz_PaymentsConserveFunds(uint128 total, uint64 a, uint64 b, bool kycB) public {
        total = uint128(bound(total, 10_000, 1e15));
        uint256 p1 = bound(a, 1, 1e15);
        uint256 p2 = bound(b, 1, 1e15);
        uint256 id = _invoice(total);
        _pay(id, seller, buyer, p1);
        _pay(id, seller, kycB ? buyer : unverifiedBuyer, p2);

        InvoiceBook.Invoice memory inv = book.getInvoice(id);
        assertLe(inv.paidUsdc6, inv.amountUsdc6);
        assertEq(book.sellerBalanceUsdc6(seller), inv.paidUsdc6);
        assertEq(
            uint8(inv.status),
            uint8(inv.paidUsdc6 == total ? InvoiceBook.Status.Paid : InvoiceBook.Status.Partial)
        );
        assertEq(address(book).balance, (p1 + p2) * SCALE);
        _assertSolvent();
    }
}
