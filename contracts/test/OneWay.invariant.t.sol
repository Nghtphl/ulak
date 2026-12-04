// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

// Handler-based stateful invariant test for the one-way bridge, on one local EVM:
// UlakGateway -> REAL TeleporterMessenger ("C-Chain") -> Warp -> REAL TeleporterMessenger
// ("L1") -> UlakMinter -> InvoiceBook (Rail.Minter).
// MOCKED: Warp precompile (MockWarp), nativeMinter precompile (MockNativeMinterPrecompile), and
// USDC (MockFiatTokenEip3009: EIP-3009 window and nonces, no signature check; signatures are
// covered by the fork tests against the real Fuji USDC).
//
// The fuzzer runs random sequences of: create, cancel, pay (C-Chain), relay (L1 delivery),
// withdraw, refund attempts and KYC on/off. Violations seen inside a call are counted in ghost
// variables the invariants require to stay zero.

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {TeleporterMessenger} from "@teleporter/TeleporterMessenger.sol";
import {ITeleporterMessenger} from "@teleporter/ITeleporterMessenger.sol";
import {KycGate} from "../src/KycGate.sol";
import {IKycGate} from "../src/interfaces/IKycGate.sol";
import {InvoiceBook} from "../src/InvoiceBook.sol";
import {UlakMinter} from "../src/UlakMinter.sol";
import {UlakGateway} from "../src/UlakGateway.sol";
import {IFiatTokenV2} from "../src/interfaces/IFiatTokenV2.sol";
import {MockWarp} from "./mocks/MockWarp.sol";
import {MockNativeMinterPrecompile} from "./mocks/MockNativeMinterPrecompile.sol";
import {MockFiatTokenEip3009} from "./mocks/MockFiatTokenEip3009.sol";

contract OneWayHandler is Test {
    MockFiatTokenEip3009 public immutable usdc;
    UlakGateway public immutable gateway;
    TeleporterMessenger public immutable l1Messenger;
    MockWarp public immutable warp;
    InvoiceBook public immutable book;
    KycGate public immutable kyc;
    address public immutable owner;

    address[] public actors;
    uint256[] public pendingAmounts; // undelivered payments, FIFO with warp messages
    uint256 public nextToRelay; // index into warp messages
    uint256 public undeliveredUsdc6;
    uint256 public ghostRefundSucceeded;
    uint256 internal saltCounter;

    constructor(
        MockFiatTokenEip3009 usdc_,
        UlakGateway gateway_,
        TeleporterMessenger l1Messenger_,
        MockWarp warp_,
        InvoiceBook book_,
        KycGate kyc_,
        address owner_
    ) {
        usdc = usdc_;
        gateway = gateway_;
        l1Messenger = l1Messenger_;
        warp = warp_;
        book = book_;
        kyc = kyc_;
        owner = owner_;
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

    function setKyc(uint256 actorSeed, bool on) external {
        vm.prank(owner);
        kyc.setVerified(_actor(actorSeed), on);
    }

    function create(uint256 actorSeed, uint256 amount) external {
        address seller = _actor(actorSeed);
        if (!kyc.isVerified(seller)) return;
        amount = bound(amount, 10_000, 50_000_000);
        vm.prank(seller);
        // casting to 'uint128' is safe because amount is bounded above
        // forge-lint: disable-next-line(unsafe-typecast)
        book.createInvoice(uint128(amount), bytes32("INV"));
    }

    function cancel(uint256 invoiceSeed) external {
        uint256 n = book.nextInvoiceId();
        if (n == 1) return;
        uint256 id = 1 + (invoiceSeed % (n - 1));
        InvoiceBook.Invoice memory inv = book.getInvoice(id);
        if (inv.status != InvoiceBook.Status.Open) return;
        vm.prank(inv.seller);
        book.cancelInvoice(id);
    }

    function pay(uint256 invoiceSeed, uint256 buyerSeed, uint256 sellerSeed, uint256 amount)
        external
    {
        uint256 n = book.nextInvoiceId();
        // Mostly real invoices, sometimes unknown ids or a wrong seller.
        uint256 id = n == 1 ? invoiceSeed % 5 : 1 + (invoiceSeed % (n + 1));
        address seller = book.getInvoice(id).seller;
        if (seller == address(0) || sellerSeed % 7 == 0) seller = _actor(sellerSeed);
        address buyer = _actor(buyerSeed);
        amount = bound(amount, 10_000, 20_000_000);
        usdc.mint(buyer, amount);
        bytes32 salt = keccak256(abi.encode(++saltCounter));
        bytes32 nonce = gateway.payNonce(id, seller, amount, salt);
        gateway.pay(id, seller, salt, buyer, amount, 0, block.timestamp + 1, nonce, "");
        pendingAmounts.push(amount);
        undeliveredUsdc6 += amount;
    }

    function relay() external {
        if (nextToRelay >= warp.sentCount()) return;
        warp.setPending(nextToRelay);
        l1Messenger.receiveCrossChainMessage(0, address(this));
        undeliveredUsdc6 -= pendingAmounts[nextToRelay];
        nextToRelay++;
    }

    function withdraw(uint256 actorSeed) external {
        address a = _actor(actorSeed);
        if (book.sellerBalanceUsdc6(a) == 0) return;
        vm.prank(a);
        book.withdraw();
    }

    function tryRefund(uint256 refundSeed) external {
        uint256 count = book.refundCount();
        if (count == 0) return;
        vm.prank(owner);
        try book.refund(refundSeed % count) {
            ghostRefundSucceeded++;
        } catch {}
    }
}

contract OneWayInvariantTest is Test {
    address internal constant WARP = 0x0200000000000000000000000000000000000005;
    address internal constant NATIVE_MINTER = 0x0200000000000000000000000000000000000001;
    bytes32 internal constant FUJI_C_ID =
        0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5;
    bytes32 internal constant L1_ID =
        0x15bae24fa3f828b4b5ebe4f98692bd0d5117b2f5a8c55e198a27f44fb24523c3;
    uint256 internal constant SCALE = 1e12;

    OneWayHandler internal handler;
    MockFiatTokenEip3009 internal usdc;
    UlakGateway internal gateway;
    UlakMinter internal minter;
    InvoiceBook internal book;
    MockNativeMinterPrecompile internal nm;

    function setUp() public {
        address owner = makeAddr("owner");
        vm.etch(WARP, address(new MockWarp()).code);
        vm.etch(NATIVE_MINTER, address(new MockNativeMinterPrecompile()).code);
        vm.deal(NATIVE_MINTER, 1e40);
        MockWarp warp = MockWarp(WARP);
        nm = MockNativeMinterPrecompile(NATIVE_MINTER);

        TeleporterMessenger cMessenger = new TeleporterMessenger();
        TeleporterMessenger l1Messenger = new TeleporterMessenger();
        warp.setChainOf(address(cMessenger), FUJI_C_ID);
        warp.setChainOf(address(l1Messenger), L1_ID);

        KycGate kyc = new KycGate(owner);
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
        minter = new UlakMinter(owner, address(l1Messenger), FUJI_C_ID, book);
        nm.setEnabled(address(minter), true);
        usdc = new MockFiatTokenEip3009();
        gateway = new UlakGateway(
            owner,
            IFiatTokenV2(address(usdc)),
            ITeleporterMessenger(address(cMessenger)),
            L1_ID,
            address(minter),
            address(book),
            300_000
        );
        vm.startPrank(owner);
        book.setMinter(address(minter));
        minter.setGateway(address(gateway));
        book.setOperator(owner, true);
        vm.stopPrank();

        handler = new OneWayHandler(usdc, gateway, l1Messenger, warp, book, kyc, owner);
        vm.startPrank(owner);
        for (uint256 i; i < handler.actorCount(); ++i) {
            kyc.setVerified(handler.actors(i), true);
        }
        vm.stopPrank();
        targetContract(address(handler));
    }

    /// @dev Every USDC paid on C-Chain is either minted on the L1 or still in flight.
    function invariant_PaidEqualsMintedPlusInFlight() public view {
        assertEq(
            gateway.totalPaidUsdc6(), minter.totalMintedUsdc6() + handler.undeliveredUsdc6()
        );
    }

    /// @dev Locked USDC on C-Chain backs everything minted: gateway balance == accounting.
    function invariant_GatewayHoldsLocked() public view {
        assertEq(usdc.balanceOf(address(gateway)), gateway.totalLockedUsdc6());
        assertGe(gateway.totalLockedUsdc6(), minter.totalMintedUsdc6());
        assertEq(nm.totalMinted(), minter.totalMintedUsdc6() * SCALE);
    }

    /// @dev InvoiceBook holds exactly what it owes: seller credits + pending refunds.
    function invariant_BookBalanceEqualsCreditPlusPendingRefunds() public view {
        uint256 owed;
        for (uint256 i; i < handler.actorCount(); ++i) {
            owed += book.sellerBalanceUsdc6(handler.actors(i));
        }
        uint256 n = book.refundCount();
        for (uint256 i; i < n; ++i) {
            InvoiceBook.Refund memory r = book.getRefund(i);
            if (!r.done) owed += r.amountUsdc6;
        }
        assertEq(address(book).balance, owed * SCALE);
    }

    /// @dev On the Minter rail a refund can never be sent (it would burn the coin).
    function invariant_RefundAlwaysReverts() public view {
        assertEq(handler.ghostRefundSucceeded(), 0);
    }
}
