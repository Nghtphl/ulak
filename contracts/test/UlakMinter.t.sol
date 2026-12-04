// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

// UlakMinter and InvoiceBook's Minter rail, on one local EVM.
// MOCK: the nativeMinter precompile (test/mocks/MockNativeMinterPrecompile.sol: mints with the
// deal cheatcode, keeps the allow list, charges the subnet-evm gas). TeleporterMessenger is an
// address the test pranks as; the real messenger path is in OneWayIntegration.fork.t.sol.

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {KycGate} from "../src/KycGate.sol";
import {IKycGate} from "../src/interfaces/IKycGate.sol";
import {InvoiceBook} from "../src/InvoiceBook.sol";
import {UlakMinter} from "../src/UlakMinter.sol";
import {MockNativeMinterPrecompile} from "./mocks/MockNativeMinterPrecompile.sol";

contract UlakMinterTest is Test {
    address internal constant NATIVE_MINTER = 0x0200000000000000000000000000000000000001;
    bytes32 internal constant FUJI_C_ID =
        0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5;
    address internal constant TELEPORTER = 0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf;
    uint256 internal constant SCALE = 1e12;

    address internal owner = makeAddr("owner");
    address internal gateway = makeAddr("gateway");
    address internal seller = makeAddr("seller");
    address internal buyer = makeAddr("buyer");

    KycGate internal kyc;
    InvoiceBook internal book;
    UlakMinter internal minter;
    MockNativeMinterPrecompile internal nm;

    event MintedForInvoice(uint256 indexed invoiceId, address indexed buyer, uint256 amountUsdc6);
    event PaymentApplied(
        uint256 indexed invoiceId,
        address indexed buyer,
        address indexed seller,
        uint256 appliedUsdc6,
        uint256 paidUsdc6,
        InvoiceBook.Status status
    );

    function setUp() public {
        vm.etch(NATIVE_MINTER, address(new MockNativeMinterPrecompile()).code);
        nm = MockNativeMinterPrecompile(NATIVE_MINTER);
        vm.deal(NATIVE_MINTER, 1e30); // the mock mints out of this balance

        kyc = new KycGate(owner);
        book = _minterBook();
        minter = new UlakMinter(owner, TELEPORTER, FUJI_C_ID, book);
        vm.startPrank(owner);
        book.setMinter(address(minter));
        minter.setGateway(gateway);
        kyc.setVerified(seller, true);
        kyc.setVerified(buyer, true);
        vm.stopPrank();
        nm.setEnabled(address(minter), true);
    }

    function _minterBook() internal returns (InvoiceBook) {
        return new InvoiceBook(
            owner,
            IKycGate(address(kyc)),
            InvoiceBook.Rail.Minter,
            address(0),
            bytes32(0),
            address(0),
            IERC20(address(0)),
            0
        );
    }

    function _invoice(uint128 amount) internal returns (uint256 id) {
        vm.prank(seller);
        id = book.createInvoice(amount, bytes32("INV-1"));
    }

    function _deliver(uint256 id, address buyer_, uint256 amount) internal {
        vm.prank(TELEPORTER);
        minter.receiveTeleporterMessage(FUJI_C_ID, gateway, abi.encode(id, seller, buyer_, amount));
    }

    // ---- configuration ----------------------------------------------------------------

    function test_Constructor_RejectsZero() public {
        vm.expectRevert(UlakMinter.InvalidConfig.selector);
        new UlakMinter(owner, address(0), FUJI_C_ID, book);
        vm.expectRevert(UlakMinter.InvalidConfig.selector);
        new UlakMinter(owner, TELEPORTER, bytes32(0), book);
        vm.expectRevert(UlakMinter.InvalidConfig.selector);
        new UlakMinter(owner, TELEPORTER, FUJI_C_ID, InvoiceBook(payable(address(0))));
    }

    function test_SetGateway_OnceOnlyOwnerNonZero() public {
        UlakMinter m = new UlakMinter(owner, TELEPORTER, FUJI_C_ID, book);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, seller));
        vm.prank(seller);
        m.setGateway(gateway);
        vm.startPrank(owner);
        vm.expectRevert(UlakMinter.InvalidConfig.selector);
        m.setGateway(address(0));
        m.setGateway(gateway);
        assertEq(m.gateway(), gateway);
        vm.expectRevert(UlakMinter.GatewayAlreadySet.selector);
        m.setGateway(makeAddr("other"));
        vm.stopPrank();
    }

    function test_Book_SetMinter_OnceOnlyOwnerNonZeroMinterRail() public {
        InvoiceBook b = _minterBook();
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, seller));
        vm.prank(seller);
        b.setMinter(address(minter));
        vm.startPrank(owner);
        vm.expectRevert(InvoiceBook.InvalidConfig.selector);
        b.setMinter(address(0));
        b.setMinter(address(minter));
        vm.expectRevert(InvoiceBook.MinterAlreadySet.selector);
        b.setMinter(address(minter));
        vm.stopPrank();

        InvoiceBook erc20Book = new InvoiceBook(
            owner,
            IKycGate(address(kyc)),
            InvoiceBook.Rail.Erc20,
            address(0),
            bytes32(0),
            address(0),
            IERC20(makeAddr("usdc")),
            0
        );
        vm.expectRevert(InvoiceBook.WrongRail.selector);
        vm.prank(owner);
        erc20Book.setMinter(address(minter));
    }

    function test_Book_MinterRail_RejectsOtherRailArguments() public {
        vm.expectRevert(InvoiceBook.InvalidConfig.selector);
        new InvoiceBook(
            owner,
            IKycGate(address(kyc)),
            InvoiceBook.Rail.Minter,
            address(0),
            bytes32(0),
            address(0),
            IERC20(makeAddr("usdc")),
            0
        );
        vm.expectRevert(InvoiceBook.InvalidConfig.selector);
        new InvoiceBook(
            owner,
            IKycGate(address(kyc)),
            InvoiceBook.Rail.Minter,
            makeAddr("remote"),
            bytes32(0),
            address(0),
            IERC20(address(0)),
            0
        );
    }

    // ---- source checks ----------------------------------------------------------------

    function test_Receive_RejectsWrongMessenger() public {
        uint256 id = _invoice(1_000_000);
        vm.expectRevert(UlakMinter.NotTeleporter.selector);
        vm.prank(makeAddr("fakeMessenger"));
        minter.receiveTeleporterMessage(FUJI_C_ID, gateway, abi.encode(id, seller, buyer, 1e6));
    }

    function test_Receive_RejectsWrongChain() public {
        uint256 id = _invoice(1_000_000);
        vm.expectRevert(UlakMinter.WrongSourceChain.selector);
        vm.prank(TELEPORTER);
        minter.receiveTeleporterMessage(
            keccak256("other chain"), gateway, abi.encode(id, seller, buyer, 1e6)
        );
    }

    function test_Receive_RejectsWrongOriginSender() public {
        uint256 id = _invoice(1_000_000);
        vm.expectRevert(UlakMinter.WrongOriginSender.selector);
        vm.prank(TELEPORTER);
        minter.receiveTeleporterMessage(
            FUJI_C_ID, makeAddr("impostor"), abi.encode(id, seller, buyer, 1e6)
        );
    }

    function test_Receive_RejectsWhileGatewayUnset() public {
        UlakMinter m = new UlakMinter(owner, TELEPORTER, FUJI_C_ID, book);
        vm.expectRevert(UlakMinter.GatewayNotSet.selector);
        vm.prank(TELEPORTER);
        m.receiveTeleporterMessage(FUJI_C_ID, address(0), abi.encode(1, seller, buyer, 1e6));
    }

    function test_Receive_RejectsZeroAmount() public {
        uint256 id = _invoice(1_000_000);
        vm.expectRevert(UlakMinter.ZeroAmount.selector);
        _deliver(id, buyer, 0);
    }

    // ---- mint and delivery ------------------------------------------------------------

    function test_Receive_MintsScaledAndPaysInvoice() public {
        uint256 id = _invoice(1_000_000);
        vm.expectEmit(address(minter));
        emit MintedForInvoice(id, buyer, 600_000);
        vm.expectEmit(address(book));
        emit PaymentApplied(id, buyer, seller, 600_000, 600_000, InvoiceBook.Status.Partial);
        _deliver(id, buyer, 600_000);

        assertEq(nm.totalMinted(), 600_000 * SCALE, "6 -> 18 decimals");
        assertEq(address(book).balance, 600_000 * SCALE);
        assertEq(address(minter).balance, 0, "minter keeps nothing");
        assertEq(minter.totalMintedUsdc6(), 600_000);

        _deliver(id, buyer, 400_000);
        InvoiceBook.Invoice memory inv = book.getInvoice(id);
        assertEq(uint8(inv.status), uint8(InvoiceBook.Status.Paid));
        assertEq(inv.paidUsdc6, 1_000_000);
        assertEq(book.sellerBalanceUsdc6(seller), 1_000_000);
        assertEq(minter.totalMintedUsdc6(), 1_000_000);
    }

    function test_Receive_OverpaymentQueuesRefund() public {
        uint256 id = _invoice(1_000_000);
        _deliver(id, buyer, 1_500_000);
        assertEq(book.sellerBalanceUsdc6(seller), 1_000_000);
        assertEq(book.refundCount(), 1);
        InvoiceBook.Refund memory r = book.getRefund(0);
        assertEq(r.amountUsdc6, 500_000);
        assertEq(uint8(r.reason), uint8(InvoiceBook.RefundReason.Overpayment));
        assertEq(address(book).balance, 1_500_000 * SCALE);
    }

    function test_Receive_UnverifiedBuyerQueuesRefund() public {
        uint256 id = _invoice(1_000_000);
        address stranger = makeAddr("stranger");
        _deliver(id, stranger, 300_000);
        assertEq(book.sellerBalanceUsdc6(seller), 0);
        InvoiceBook.Refund memory r = book.getRefund(0);
        assertEq(r.buyer, stranger);
        assertEq(uint8(r.reason), uint8(InvoiceBook.RefundReason.BuyerNotVerified));
    }

    function test_Receive_UnknownInvoiceQueuesRefund() public {
        _deliver(999, buyer, 300_000);
        assertEq(uint8(book.getRefund(0).reason), uint8(InvoiceBook.RefundReason.InvalidInvoice));
    }

    /// @dev If InvoiceBook reverts, the mint is undone with it (one call).
    function test_Receive_AtomicMintUndoneWhenBookReverts() public {
        InvoiceBook unwired = _minterBook(); // setMinter never called: receiveFromMinter reverts
        UlakMinter m = new UlakMinter(owner, TELEPORTER, FUJI_C_ID, unwired);
        vm.prank(owner);
        m.setGateway(gateway);
        nm.setEnabled(address(m), true);

        vm.expectRevert(InvoiceBook.NotMinter.selector);
        vm.prank(TELEPORTER);
        m.receiveTeleporterMessage(FUJI_C_ID, gateway, abi.encode(1, seller, buyer, 1e6));
        assertEq(nm.totalMinted(), 0);
        assertEq(address(m).balance, 0);
        assertEq(address(unwired).balance, 0);
        assertEq(m.totalMintedUsdc6(), 0);
    }

    function test_Receive_RevertsWhenMinterNotEnabled() public {
        nm.setEnabled(address(minter), false);
        uint256 id = _invoice(1_000_000);
        vm.expectRevert("MockNativeMinter: not enabled");
        _deliver(id, buyer, 1e6);
    }

    function test_Minter_RejectsNativeTransfers() public {
        vm.deal(buyer, 1 ether);
        vm.prank(buyer);
        (bool ok,) = address(minter).call{value: 1}("");
        assertFalse(ok);
    }

    // ---- InvoiceBook Minter rail --------------------------------------------------------

    function test_Book_ReceiveFromMinter_OnlyMinter() public {
        vm.deal(buyer, 1 ether);
        vm.expectRevert(InvoiceBook.NotMinter.selector);
        vm.prank(buyer);
        book.receiveFromMinter{value: SCALE}(1, seller, buyer);
    }

    function test_Book_ReceiveFromMinter_RejectsZeroAndDust() public {
        vm.deal(address(minter), 1 ether);
        vm.startPrank(address(minter));
        vm.expectRevert(InvoiceBook.ZeroAmount.selector);
        book.receiveFromMinter(1, seller, buyer);
        vm.expectRevert(InvoiceBook.NotWholeUsdcUnit.selector);
        book.receiveFromMinter{value: SCALE + 1}(1, seller, buyer);
        vm.stopPrank();
    }

    function test_Book_ReceiveFromMinter_WrongRail() public {
        InvoiceBook nativeBook = new InvoiceBook(
            owner,
            IKycGate(address(kyc)),
            InvoiceBook.Rail.Native,
            makeAddr("remote"),
            FUJI_C_ID,
            makeAddr("home"),
            IERC20(address(0)),
            100_000
        );
        vm.deal(address(minter), 1 ether);
        vm.expectRevert(InvoiceBook.WrongRail.selector);
        vm.prank(address(minter));
        nativeBook.receiveFromMinter{value: SCALE}(1, seller, buyer);
    }

    function test_Book_RefundRevertsOnMinterRailAndQueueStays() public {
        uint256 id = _invoice(1_000_000);
        _deliver(id, buyer, 1_200_000);
        vm.prank(owner);
        book.setOperator(owner, true);
        vm.expectRevert(InvoiceBook.RefundBridgeUnavailable.selector);
        vm.prank(owner);
        book.refund(0);
        InvoiceBook.Refund memory r = book.getRefund(0);
        assertFalse(r.done);
        assertEq(r.amountUsdc6, 200_000);
        assertEq(address(book).balance, 1_200_000 * SCALE, "nothing burned");
    }

    function test_Book_WithdrawSendsNativeOnL1() public {
        uint256 id = _invoice(1_000_000);
        _deliver(id, buyer, 1_000_000);
        uint256 before = seller.balance;
        vm.prank(seller);
        book.withdraw();
        assertEq(seller.balance - before, 1_000_000 * SCALE);
        assertEq(book.sellerBalanceUsdc6(seller), 0);
    }
}
