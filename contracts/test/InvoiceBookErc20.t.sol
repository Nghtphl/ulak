// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {KycGate} from "../src/KycGate.sol";
import {IKycGate} from "../src/interfaces/IKycGate.sol";
import {InvoiceBook} from "../src/InvoiceBook.sol";
import {MockUSDC} from "./mocks/MockUSDC.sol";

/// @notice InvoiceBook on the ERC-20 rail (C-Chain fallback, decision point K2). Same payment
/// core as the native rail; USDC is a 6-decimal mock here.
contract InvoiceBookErc20Test is Test {
    KycGate internal kyc;
    MockUSDC internal usdc;
    InvoiceBook internal book;

    address internal owner = makeAddr("owner");
    address internal router = makeAddr("payRouter");
    address internal operator = makeAddr("operator");
    address internal seller = makeAddr("seller");
    address internal buyer = makeAddr("buyer");
    address internal unverifiedBuyer = makeAddr("unverifiedBuyer");

    function setUp() public {
        kyc = new KycGate(owner);
        usdc = new MockUSDC();
        book = new InvoiceBook(
            owner,
            IKycGate(address(kyc)),
            InvoiceBook.Rail.Erc20,
            address(0),
            bytes32(0),
            address(0),
            IERC20(address(usdc)),
            0
        );
        vm.startPrank(owner);
        book.setPayRouter(router);
        book.setOperator(operator, true);
        kyc.setVerified(seller, true);
        kyc.setVerified(buyer, true);
        vm.stopPrank();
        usdc.mint(router, 1_000_000_000);
        vm.prank(router);
        usdc.approve(address(book), type(uint256).max);
    }

    function _invoice(uint128 amountUsdc6) internal returns (uint256 id) {
        vm.prank(seller);
        id = book.createInvoice(amountUsdc6, bytes32("INV-1"));
    }

    function _pay(uint256 id, address buyer_, uint256 usdc6) internal {
        vm.prank(router);
        book.payErc20(id, seller, buyer_, usdc6);
    }

    function test_PartialFullAndWithdraw() public {
        uint256 id = _invoice(12_000_000);
        _pay(id, buyer, 7_000_000);
        assertEq(uint8(book.getInvoice(id).status), uint8(InvoiceBook.Status.Partial));
        _pay(id, buyer, 5_000_000);
        assertEq(uint8(book.getInvoice(id).status), uint8(InvoiceBook.Status.Paid));
        assertEq(usdc.balanceOf(address(book)), 12_000_000);

        vm.prank(seller);
        book.withdraw();
        assertEq(usdc.balanceOf(seller), 12_000_000);
        assertEq(usdc.balanceOf(address(book)), 0);
    }

    function test_Overpayment_RefundTransfersUsdc() public {
        uint256 id = _invoice(12_000_000);
        _pay(id, buyer, 15_000_000);
        assertEq(book.getRefund(0).amountUsdc6, 3_000_000);

        vm.prank(operator);
        book.refund(0);
        assertEq(usdc.balanceOf(buyer), 3_000_000);
        assertEq(usdc.balanceOf(address(book)), 12_000_000);
    }

    function test_UnverifiedBuyer_QueuedThenRefunded() public {
        uint256 id = _invoice(12_000_000);
        _pay(id, unverifiedBuyer, 7_000_000);
        assertEq(uint8(book.getInvoice(id).status), uint8(InvoiceBook.Status.Open));
        vm.prank(operator);
        book.refund(0);
        assertEq(usdc.balanceOf(unverifiedBuyer), 7_000_000);
    }

    function test_RevertWhen_NotRouter() public {
        uint256 id = _invoice(12_000_000);
        usdc.mint(buyer, 7_000_000);
        vm.startPrank(buyer);
        usdc.approve(address(book), 7_000_000);
        vm.expectRevert(InvoiceBook.NotPayRouter.selector);
        book.payErc20(id, seller, buyer, 7_000_000);
        vm.stopPrank();
    }

    function test_RevertWhen_ZeroAmount() public {
        vm.prank(router);
        vm.expectRevert(InvoiceBook.ZeroAmount.selector);
        book.payErc20(1, seller, buyer, 0);
    }

    function test_RevertWhen_NativeEntryOnErc20Rail() public {
        vm.expectRevert(InvoiceBook.WrongRail.selector);
        book.receiveTokens(bytes32(0), address(0), address(0), "");
    }

    function test_RevertWhen_InvalidErc20Config() public {
        vm.expectRevert(InvoiceBook.InvalidConfig.selector);
        new InvoiceBook(
            owner,
            IKycGate(address(kyc)),
            InvoiceBook.Rail.Erc20,
            address(0),
            bytes32(0),
            address(0),
            IERC20(address(0)),
            0
        );
    }
}
