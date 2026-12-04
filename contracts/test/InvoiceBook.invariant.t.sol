// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

// Handler-based stateful invariant test for InvoiceBook (native rail). The fuzzer runs random
// sequences of: create, cancel, pay (the NativeTokenRemote callback), withdraw, refund and KYC
// on/off, then the invariants below are checked after every call.
//
// Handler assertions would only make the call revert (and be ignored), so violations seen inside
// a call are counted in ghost variables that the invariants require to stay zero.

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {KycGate} from "../src/KycGate.sol";
import {IKycGate} from "../src/interfaces/IKycGate.sol";
import {InvoiceBook} from "../src/InvoiceBook.sol";
import {MockNativeTokenRemote} from "./mocks/MockNativeTokenRemote.sol";

contract InvoiceBookHandler is Test {
    uint256 internal constant SCALE = 1e12;
    bytes32 internal constant HOME_ID =
        0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5;

    InvoiceBook public immutable book;
    KycGate public immutable kyc;
    MockNativeTokenRemote public immutable remote;
    address public immutable owner;
    address public immutable operator;
    address public immutable tokenHome;
    address public immutable router;

    address[] public actors;

    // ghosts
    uint256 public ghostPaymentAppliedToClosed;
    uint256 public ghostDoubleRefund;
    uint256 public ghostPaidOverAmount;
    mapping(uint256 refundId => uint256) public sentCount;
    uint256 public calls;

    constructor(
        InvoiceBook book_,
        KycGate kyc_,
        MockNativeTokenRemote remote_,
        address owner_,
        address operator_,
        address tokenHome_,
        address router_
    ) {
        book = book_;
        kyc = kyc_;
        remote = remote_;
        owner = owner_;
        operator = operator_;
        tokenHome = tokenHome_;
        router = router_;
        for (uint256 i; i < 4; ++i) {
            actors.push(makeAddr(string.concat("actor", vm.toString(i))));
        }
    }

    function actorCount() external view returns (uint256) {
        return actors.length;
    }

    function _actor(uint256 seed) internal view returns (address) {
        return actors[seed % actors.length];
    }

    function _existingInvoice(uint256 seed) internal view returns (uint256) {
        uint256 next = book.nextInvoiceId();
        // Mostly real ids, sometimes an id that was never issued.
        return seed % 8 == 0 ? next + (seed % 3) : 1 + (seed % next);
    }

    function setKyc(uint256 actorSeed, bool verified) external {
        ++calls;
        vm.prank(owner);
        kyc.setVerified(_actor(actorSeed), verified);
    }

    function create(uint256 actorSeed, uint128 amount) external {
        ++calls;
        address seller = _actor(actorSeed);
        if (!kyc.isVerified(seller)) return;
        amount = uint128(bound(amount, 10_000, 1e13));
        vm.prank(seller);
        book.createInvoice(amount, bytes32(uint256(amount)));
    }

    function cancel(uint256 idSeed) external {
        ++calls;
        uint256 id = _existingInvoice(idSeed);
        InvoiceBook.Invoice memory inv = book.getInvoice(id);
        if (inv.status != InvoiceBook.Status.Open) return;
        vm.prank(inv.seller);
        book.cancelInvoice(id);
    }

    /// @dev What NativeTokenRemote does after minting: receiveTokens with msg.value.
    function pay(uint256 idSeed, uint256 buyerSeed, uint256 amount, bool wrongSeller) external {
        ++calls;
        uint256 id = _existingInvoice(idSeed);
        InvoiceBook.Invoice memory before = book.getInvoice(id);
        address seller =
            wrongSeller || before.seller == address(0) ? _actor(idSeed >> 8) : before.seller;
        amount = bound(amount, 1, 2e13);

        vm.deal(address(remote), amount * SCALE);
        vm.prank(address(remote));
        book.receiveTokens{value: amount * SCALE}(
            HOME_ID, tokenHome, router, abi.encode(id, seller, _actor(buyerSeed))
        );

        InvoiceBook.Invoice memory afterInv = book.getInvoice(id);
        bool closed = before.status == InvoiceBook.Status.Paid
            || before.status == InvoiceBook.Status.Cancelled
            || before.status == InvoiceBook.Status.None;
        if (closed && afterInv.paidUsdc6 != before.paidUsdc6) ++ghostPaymentAppliedToClosed;
        if (closed && afterInv.status != before.status) ++ghostPaymentAppliedToClosed;
        if (afterInv.paidUsdc6 > afterInv.amountUsdc6) ++ghostPaidOverAmount;
    }

    function withdraw(uint256 actorSeed) external {
        ++calls;
        address seller = _actor(actorSeed);
        if (book.sellerBalanceUsdc6(seller) == 0) return;
        vm.prank(seller);
        book.withdraw();
    }

    /// @dev Sometimes retries a refund that is already done; that must revert.
    function refund(uint256 idSeed) external {
        ++calls;
        uint256 n = book.refundCount();
        if (n == 0) return;
        uint256 id = idSeed % n;
        vm.prank(operator);
        try book.refund(id) {
            ++sentCount[id];
            if (sentCount[id] > 1) ++ghostDoubleRefund;
        } catch {}
    }
}

contract InvoiceBookInvariantTest is Test {
    uint256 internal constant SCALE = 1e12;
    bytes32 internal constant HOME_ID =
        0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5;

    InvoiceBook internal book;
    KycGate internal kyc;
    MockNativeTokenRemote internal remote;
    InvoiceBookHandler internal handler;

    function setUp() public {
        address owner = makeAddr("owner");
        address operator = makeAddr("operator");
        address tokenHome = makeAddr("tokenHome");
        address router = makeAddr("payRouter");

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
        handler = new InvoiceBookHandler(book, kyc, remote, owner, operator, tokenHome, router);

        vm.startPrank(owner);
        book.setPayRouter(router);
        book.setOperator(operator, true);
        for (uint256 i; i < handler.actorCount(); ++i) {
            kyc.setVerified(handler.actors(i), true);
        }
        vm.stopPrank();

        targetContract(address(handler));
    }

    /// Native balance == (sum of seller credit + sum of pending refunds) * 1e12.
    function invariant_BalanceEqualsCreditPlusPendingRefunds() public view {
        uint256 owed;
        for (uint256 i; i < handler.actorCount(); ++i) {
            owed += book.sellerBalanceUsdc6(handler.actors(i));
        }
        for (uint256 i; i < book.refundCount(); ++i) {
            InvoiceBook.Refund memory r = book.getRefund(i);
            if (!r.done) owed += r.amountUsdc6;
        }
        assertEq(address(book).balance, owed * SCALE);
    }

    /// paid <= amount for every invoice, and the status matches the amounts.
    function invariant_PaidNeverExceedsAmount() public view {
        for (uint256 id = 1; id < book.nextInvoiceId(); ++id) {
            InvoiceBook.Invoice memory inv = book.getInvoice(id);
            assertLe(inv.paidUsdc6, inv.amountUsdc6);
            if (inv.status == InvoiceBook.Status.Paid) assertEq(inv.paidUsdc6, inv.amountUsdc6);
            if (inv.status == InvoiceBook.Status.Open || inv.status == InvoiceBook.Status.Cancelled)
            {
                assertEq(inv.paidUsdc6, 0);
            }
        }
        assertEq(handler.ghostPaidOverAmount(), 0);
    }

    /// No payment is ever applied to a Paid, Cancelled or never-issued invoice.
    function invariant_NoPaymentOnClosedInvoice() public view {
        assertEq(handler.ghostPaymentAppliedToClosed(), 0);
    }

    /// A refund is sent at most once, and every sent refund is marked done.
    function invariant_RefundSentAtMostOnce() public view {
        assertEq(handler.ghostDoubleRefund(), 0);
        for (uint256 i; i < book.refundCount(); ++i) {
            if (handler.sentCount(i) == 1) assertTrue(book.getRefund(i).done);
        }
        assertEq(remote.sendCount(), _sent());
    }

    function _sent() internal view returns (uint256 n) {
        for (uint256 i; i < book.refundCount(); ++i) {
            n += handler.sentCount(i);
        }
    }
}
