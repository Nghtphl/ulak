// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

// Every field (indexed topics and data) of the events the CSV export is built from:
// InvoiceCreated, PaymentApplied, RefundQueued, RefundSent, Withdrawn. Each expectEmit checks
// all three topics, the data and the emitter.

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {KycGate} from "../src/KycGate.sol";
import {IKycGate} from "../src/interfaces/IKycGate.sol";
import {InvoiceBook} from "../src/InvoiceBook.sol";
import {MockNativeTokenRemote} from "./mocks/MockNativeTokenRemote.sol";

contract InvoiceBookEventsTest is Test {
    bytes32 internal constant HOME_ID =
        0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5;
    uint256 internal constant SCALE = 1e12;

    KycGate internal kyc;
    MockNativeTokenRemote internal remote;
    InvoiceBook internal book;
    address internal owner = makeAddr("owner");
    address internal tokenHome = makeAddr("tokenHome");
    address internal router = makeAddr("payRouter");
    address internal operator = makeAddr("operator");
    address internal seller = makeAddr("seller");
    address internal buyer = makeAddr("buyer");
    address internal stranger = makeAddr("stranger");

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
            250_000
        );
        vm.startPrank(owner);
        book.setPayRouter(router);
        book.setOperator(operator, true);
        kyc.setVerified(seller, true);
        kyc.setVerified(buyer, true);
        vm.stopPrank();
    }

    function _create(uint128 amount, bytes32 ref) internal returns (uint256 id) {
        vm.prank(seller);
        id = book.createInvoice(amount, ref);
    }

    function _pay(uint256 id, address seller_, address buyer_, uint256 usdc6) internal {
        vm.deal(address(remote), usdc6 * SCALE);
        vm.prank(address(remote));
        book.receiveTokens{value: usdc6 * SCALE}(
            HOME_ID, tokenHome, router, abi.encode(id, seller_, buyer_)
        );
    }

    function _expect() internal {
        vm.expectEmit(true, true, true, true, address(book));
    }

    function test_Event_InvoiceCreated() public {
        _expect();
        emit InvoiceBook.InvoiceCreated(1, seller, 12_345_678, bytes32("FTR-2026-0042"));
        _create(12_345_678, bytes32("FTR-2026-0042"));

        _expect();
        emit InvoiceBook.InvoiceCreated(2, seller, 10_000, bytes32(0));
        _create(10_000, bytes32(0));
    }

    function test_Event_PaymentApplied_PartialThenPaid() public {
        uint256 id = _create(10_000_000, "INV");

        _expect();
        emit InvoiceBook.PaymentApplied(
            id, buyer, seller, 4_000_000, 4_000_000, InvoiceBook.Status.Partial
        );
        _pay(id, seller, buyer, 4_000_000);

        _expect();
        emit InvoiceBook.PaymentApplied(
            id, buyer, seller, 6_000_000, 10_000_000, InvoiceBook.Status.Paid
        );
        _pay(id, seller, buyer, 6_000_000);
    }

    function test_Event_Overpayment_AppliedThenRefundQueued() public {
        uint256 id = _create(10_000_000, "INV");

        _expect();
        emit InvoiceBook.PaymentApplied(
            id, buyer, seller, 10_000_000, 10_000_000, InvoiceBook.Status.Paid
        );
        _expect();
        emit InvoiceBook.RefundQueued(0, buyer, id, 2_500_000, InvoiceBook.RefundReason.Overpayment);
        _pay(id, seller, buyer, 12_500_000);
    }

    function test_Event_RefundQueued_EveryReason() public {
        uint256 id = _create(10_000_000, "INV");

        // BuyerNotVerified
        _expect();
        emit InvoiceBook.RefundQueued(
            0, stranger, id, 1_000_000, InvoiceBook.RefundReason.BuyerNotVerified
        );
        _pay(id, seller, stranger, 1_000_000);

        // InvalidInvoice: never issued; the event keeps the full uint256 id even when storage
        // saturates it to uint64.
        uint256 hugeId = uint256(type(uint64).max) + 7;
        _expect();
        emit InvoiceBook.RefundQueued(
            1, buyer, hugeId, 2_000_000, InvoiceBook.RefundReason.InvalidInvoice
        );
        _pay(hugeId, seller, buyer, 2_000_000);
        assertEq(book.getRefund(1).invoiceId, type(uint64).max);

        // InvalidInvoice: wrong seller for a real invoice
        _expect();
        emit InvoiceBook.RefundQueued(
            2, buyer, id, 3_000_000, InvoiceBook.RefundReason.InvalidInvoice
        );
        _pay(id, stranger, buyer, 3_000_000);

        // SellerNotVerified
        vm.prank(owner);
        kyc.setVerified(seller, false);
        _expect();
        emit InvoiceBook.RefundQueued(
            3, buyer, id, 4_000_000, InvoiceBook.RefundReason.SellerNotVerified
        );
        _pay(id, seller, buyer, 4_000_000);
    }

    function test_Event_RefundSent() public {
        uint256 id = _create(10_000_000, "INV");
        _pay(id, seller, stranger, 1_500_000);

        _expect();
        emit InvoiceBook.RefundSent(0, stranger, 1_500_000);
        vm.prank(operator);
        book.refund(0);
    }

    function test_Event_Withdrawn() public {
        uint256 id = _create(10_000_000, "INV");
        _pay(id, seller, buyer, 7_250_000);

        _expect();
        emit InvoiceBook.Withdrawn(seller, 7_250_000);
        vm.prank(seller);
        book.withdraw();
        assertEq(seller.balance, 7_250_000 * SCALE);
    }
}
