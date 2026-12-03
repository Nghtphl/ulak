// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20TokenTransferrer} from "@ictt/interfaces/IERC20TokenTransferrer.sol";
import {PayRouter} from "../src/PayRouter.sol";
import {IFiatTokenV2} from "../src/interfaces/IFiatTokenV2.sol";

/// @notice PayRouter unit tests that need no chain. USDC flows are in PayRouter.fork.t.sol.
contract PayRouterTest is Test {
    PayRouter internal router;
    address internal owner = makeAddr("owner");
    address internal usdc = makeAddr("usdc");
    address internal home = makeAddr("home");
    bytes32 internal constant L1_ID = keccak256("test-l1");
    address internal remote = makeAddr("remote");
    address internal book = makeAddr("book");
    address internal treasury = makeAddr("treasury");
    address internal seller = makeAddr("seller");
    bytes32 internal constant SALT = keccak256("salt-1");

    function setUp() public {
        router = _deploy(L1_ID, remote, book, 400_000, 200_000);
    }

    function _deploy(bytes32 l1, address remote_, address book_, uint256 req, uint256 rec)
        internal
        returns (PayRouter)
    {
        return new PayRouter(
            owner,
            IFiatTokenV2(usdc),
            IERC20TokenTransferrer(home),
            l1,
            remote_,
            book_,
            treasury,
            req,
            rec
        );
    }

    function test_PayNonce_MatchesSpec() public view {
        bytes32 expected = keccak256(
            abi.encode(
                keccak256("Ulak.Pay.v1"),
                uint256(7),
                seller,
                uint256(7_000_000),
                bytes32("salt"),
                L1_ID,
                remote,
                book,
                address(router)
            )
        );
        assertEq(router.payNonce(7, seller, 7_000_000, bytes32("salt")), expected);
    }

    function test_PayNonce_BindsEveryField() public {
        bytes32 n = router.payNonce(1, seller, 7_000_000, SALT);
        assertTrue(n != router.payNonce(2, seller, 7_000_000, SALT), "invoice");
        assertTrue(n != router.payNonce(1, makeAddr("other"), 7_000_000, SALT), "seller");
        assertTrue(n != router.payNonce(1, seller, 7_000_001, SALT), "amount");
        assertTrue(n != router.payNonce(1, seller, 7_000_000, bytes32("other")), "salt");
        assertTrue(
            n != _deploy(keccak256("x"), remote, book, 2, 1).payNonce(1, seller, 7e6, SALT), "L1"
        );
        assertTrue(
            n != _deploy(L1_ID, makeAddr("r2"), book, 2, 1).payNonce(1, seller, 7e6, SALT), "remote"
        );
        assertTrue(
            n != _deploy(L1_ID, remote, makeAddr("b2"), 2, 1).payNonce(1, seller, 7e6, SALT), "book"
        );
        // Same config, different router address.
        assertTrue(
            n != _deploy(L1_ID, remote, book, 400_000, 200_000).payNonce(1, seller, 7e6, SALT),
            "router"
        );
    }

    function test_RevertWhen_NonceMismatch_BeforeTouchingUsdc() public {
        // `usdc` has no code: reaching it would revert differently.
        vm.expectRevert(PayRouter.InvoiceNonceMismatch.selector);
        router.pay(1, seller, SALT, address(1), 7_000_000, 0, type(uint256).max, bytes32("x"), "");
    }

    /// @dev L-3: payments below 0.01 USDC are rejected before anything else happens.
    function test_RevertWhen_BelowMinimumPayment() public {
        assertEq(router.MIN_PAYMENT_USDC6(), 10_000);
        vm.expectRevert(PayRouter.BelowMinimumPayment.selector);
        router.pay(1, seller, SALT, address(1), 0, 0, type(uint256).max, bytes32(0), "");
        vm.expectRevert(PayRouter.BelowMinimumPayment.selector);
        router.pay(1, seller, SALT, address(1), 9_999, 0, type(uint256).max, bytes32(0), "");
        // 10_000 passes the minimum and stops at the nonce check.
        vm.expectRevert(PayRouter.InvoiceNonceMismatch.selector);
        router.pay(1, seller, SALT, address(1), 10_000, 0, type(uint256).max, bytes32(0), "");
    }

    function test_SetGasLimits() public {
        vm.prank(owner);
        router.setGasLimits(500_000, 300_000);
        assertEq(router.requiredGasLimit(), 500_000);
        assertEq(router.recipientGasLimit(), 300_000);
    }

    function test_RevertWhen_GasLimitsInvalid() public {
        vm.startPrank(owner);
        vm.expectRevert(PayRouter.InvalidGasLimits.selector);
        router.setGasLimits(300_000, 300_000);
        vm.expectRevert(PayRouter.InvalidGasLimits.selector);
        router.setGasLimits(300_000, 0);
        vm.stopPrank();
    }

    function test_RevertWhen_SetGasLimitsByNonOwner() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, seller));
        vm.prank(seller);
        router.setGasLimits(500_000, 300_000);
    }

    function test_RevertWhen_ZeroConfig() public {
        vm.expectRevert(PayRouter.InvalidConfig.selector);
        _deploy(L1_ID, remote, address(0), 2, 1);
        vm.expectRevert(PayRouter.InvalidConfig.selector);
        _deploy(bytes32(0), remote, book, 2, 1);
    }
}
