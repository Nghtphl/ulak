// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

// UlakGateway on a Fuji fork with the REAL Circle USDC and the REAL Fuji TeleporterMessenger.
// MOCKED: the Warp precompile (see OneWayForkBase). The minter and book are L1 addresses that
// only feed the nonce and the message destination here; delivery is in OneWayIntegration.
//
// Run: forge test --match-path test/UlakGateway.fork.t.sol (needs FUJI_RPC_URL or the public RPC).

import {Vm} from "forge-std/Vm.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {
    ITeleporterMessenger,
    TeleporterMessage,
    TeleporterFeeInfo
} from "@teleporter/ITeleporterMessenger.sol";
import {UlakGateway} from "../src/UlakGateway.sol";
import {IFiatTokenV2} from "../src/interfaces/IFiatTokenV2.sol";
import {OneWayForkBase} from "./OneWayForkBase.sol";

contract RevertingWarp {
    fallback() external {
        revert("warp down");
    }
}

contract UlakGatewayForkTest is OneWayForkBase {
    address internal constant MINTER = address(0x3117);
    address internal constant BOOK = address(0xB00C);
    uint256 internal constant GAS = 300_000;

    UlakGateway internal gateway;
    address internal owner = makeAddr("owner");
    address internal seller = makeAddr("seller");
    address internal platform = makeAddr("platform");
    address internal releaser = makeAddr("l1Releaser");

    uint256 internal constant INVOICE = 7;
    uint256 internal constant AMOUNT = 600_000; // 0.60 USDC
    bytes32 internal constant SALT = keccak256("salt-1");

    event PaymentSent(
        uint256 indexed invoiceId,
        address indexed buyer,
        address indexed seller,
        uint256 amountUsdc6,
        bytes32 nonce,
        bytes32 teleporterMessageID
    );
    event CollateralLocked(uint256 amountUsdc6);
    event Released(address indexed to, uint256 amountUsdc6);

    function setUp() public {
        _forkFuji();
        gateway = new UlakGateway(
            owner, USDC, ITeleporterMessenger(FUJI_TELEPORTER), L1_ID, MINTER, BOOK, GAS
        );
        _fund(buyer, 10_000_000);
    }

    function _authorize(uint256 invoiceId, uint256 value, bytes32 salt)
        internal
        view
        returns (bytes32 nonce, uint256 validBefore, bytes memory sig)
    {
        nonce = gateway.payNonce(invoiceId, seller, value, salt);
        validBefore = block.timestamp + 3600;
        sig = _sign(buyerPk, address(gateway), value, 0, validBefore, nonce);
    }

    function _pay(uint256 invoiceId, uint256 value, bytes32 salt) internal returns (bytes32) {
        (bytes32 nonce, uint256 validBefore, bytes memory sig) = _authorize(invoiceId, value, salt);
        vm.prank(platform);
        return gateway.pay(invoiceId, seller, salt, buyer, value, 0, validBefore, nonce, sig);
    }

    // ---- configuration ----------------------------------------------------------------

    function test_Constructor_RejectsZeroAndLowGas() public {
        ITeleporterMessenger t = ITeleporterMessenger(FUJI_TELEPORTER);
        vm.expectRevert(UlakGateway.InvalidConfig.selector);
        new UlakGateway(owner, IFiatTokenV2(address(0)), t, L1_ID, MINTER, BOOK, GAS);
        vm.expectRevert(UlakGateway.InvalidConfig.selector);
        new UlakGateway(owner, USDC, ITeleporterMessenger(address(0)), L1_ID, MINTER, BOOK, GAS);
        vm.expectRevert(UlakGateway.InvalidConfig.selector);
        new UlakGateway(owner, USDC, t, bytes32(0), MINTER, BOOK, GAS);
        vm.expectRevert(UlakGateway.InvalidConfig.selector);
        new UlakGateway(owner, USDC, t, L1_ID, address(0), BOOK, GAS);
        vm.expectRevert(UlakGateway.InvalidConfig.selector);
        new UlakGateway(owner, USDC, t, L1_ID, MINTER, address(0), GAS);
        uint256 min = gateway.MIN_REQUIRED_GAS();
        vm.expectRevert(UlakGateway.InvalidGasLimit.selector);
        new UlakGateway(owner, USDC, t, L1_ID, MINTER, BOOK, min - 1);
    }

    function test_SetRequiredGasLimit_OwnerAndFloor() public {
        uint256 min = gateway.MIN_REQUIRED_GAS();
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, seller));
        vm.prank(seller);
        gateway.setRequiredGasLimit(min);
        vm.startPrank(owner);
        vm.expectRevert(UlakGateway.InvalidGasLimit.selector);
        gateway.setRequiredGasLimit(min - 1);
        gateway.setRequiredGasLimit(min);
        vm.stopPrank();
        assertEq(gateway.requiredGasLimit(), min);
    }

    function test_FujiTeleporterIsV1InRegistry() public view {
        assertGt(FUJI_TELEPORTER.code.length, 0);
        assertEq(ITeleporterMessenger(FUJI_TELEPORTER).getNextMessageID(L1_ID) != bytes32(0), true);
    }

    // ---- pay ------------------------------------------------------------------------

    function test_Pay_LocksUsdcAndSendsTeleporterMessage() public {
        (bytes32 nonce, uint256 validBefore, bytes memory sig) = _authorize(INVOICE, AMOUNT, SALT);
        bytes32 expectedId = ITeleporterMessenger(FUJI_TELEPORTER).getNextMessageID(L1_ID);

        vm.expectEmit(address(gateway));
        emit PaymentSent(INVOICE, buyer, seller, AMOUNT, nonce, expectedId);
        vm.recordLogs();
        vm.prank(platform);
        bytes32 id =
            gateway.pay(INVOICE, seller, SALT, buyer, AMOUNT, 0, validBefore, nonce, sig);
        assertEq(id, expectedId);

        // USDC is locked in the gateway.
        assertEq(_usdcBalance(address(gateway)), AMOUNT);
        assertEq(_usdcBalance(buyer), 10_000_000 - AMOUNT);
        assertEq(gateway.totalPaidUsdc6(), AMOUNT);
        assertEq(gateway.totalLockedUsdc6(), AMOUNT);
        assertTrue(USDC.authorizationState(buyer, nonce));

        // The real messenger's SendCrossChainMessage carries the payment to UlakMinter.
        Vm.Log[] memory logs = vm.getRecordedLogs();
        bytes32 topic = keccak256(
            "SendCrossChainMessage(bytes32,bytes32,(uint256,address,bytes32,address,uint256,address[],(uint256,address)[],bytes),(address,uint256))"
        );
        bool found;
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter != FUJI_TELEPORTER || logs[i].topics[0] != topic) continue;
            found = true;
            assertEq(logs[i].topics[1], id);
            assertEq(logs[i].topics[2], L1_ID);
            (TeleporterMessage memory m, TeleporterFeeInfo memory fee) =
                abi.decode(logs[i].data, (TeleporterMessage, TeleporterFeeInfo));
            assertEq(m.originSenderAddress, address(gateway));
            assertEq(m.destinationBlockchainID, L1_ID);
            assertEq(m.destinationAddress, MINTER);
            assertEq(m.requiredGasLimit, GAS);
            assertEq(m.allowedRelayerAddresses.length, 0);
            assertEq(m.message, abi.encode(INVOICE, seller, buyer, AMOUNT));
            assertEq(fee.feeTokenAddress, address(0));
            assertEq(fee.amount, 0);
        }
        assertTrue(found, "SendCrossChainMessage");
        assertEq(warp.sentCount(), 1, "one Warp message");
    }

    function test_Pay_SameInvoiceTwiceWithDifferentSalts() public {
        _pay(INVOICE, AMOUNT, SALT);
        _pay(INVOICE, AMOUNT, keccak256("salt-2"));
        assertEq(gateway.totalPaidUsdc6(), 2 * AMOUNT);
        assertEq(_usdcBalance(address(gateway)), 2 * AMOUNT);
    }

    function test_Pay_RejectsBelowMinimum() public {
        uint256 value = gateway.MIN_PAYMENT_USDC6() - 1;
        (bytes32 nonce, uint256 validBefore, bytes memory sig) = _authorize(INVOICE, value, SALT);
        vm.expectRevert(UlakGateway.BelowMinimumPayment.selector);
        gateway.pay(INVOICE, seller, SALT, buyer, value, 0, validBefore, nonce, sig);
    }

    /// @dev The signed nonce binds invoice, seller, amount and salt: changing any one fails.
    function test_Pay_NonceBindsEveryField() public {
        (bytes32 nonce, uint256 validBefore, bytes memory sig) = _authorize(INVOICE, AMOUNT, SALT);
        vm.expectRevert(UlakGateway.InvoiceNonceMismatch.selector);
        gateway.pay(INVOICE + 1, seller, SALT, buyer, AMOUNT, 0, validBefore, nonce, sig);
        vm.expectRevert(UlakGateway.InvoiceNonceMismatch.selector);
        gateway.pay(INVOICE, makeAddr("x"), SALT, buyer, AMOUNT, 0, validBefore, nonce, sig);
        vm.expectRevert(UlakGateway.InvoiceNonceMismatch.selector);
        gateway.pay(INVOICE, seller, SALT, buyer, AMOUNT + 1, 0, validBefore, nonce, sig);
        vm.expectRevert(UlakGateway.InvoiceNonceMismatch.selector);
        gateway.pay(INVOICE, seller, keccak256("other"), buyer, AMOUNT, 0, validBefore, nonce, sig);
    }

    function test_PayNonce_BindsDestinations() public {
        bytes32 n = gateway.payNonce(INVOICE, seller, AMOUNT, SALT);
        UlakGateway other = new UlakGateway(
            owner, USDC, ITeleporterMessenger(FUJI_TELEPORTER), L1_ID, address(0x9), BOOK, GAS
        );
        assertTrue(n != other.payNonce(INVOICE, seller, AMOUNT, SALT), "minter");
        other = new UlakGateway(
            owner, USDC, ITeleporterMessenger(FUJI_TELEPORTER), L1_ID, MINTER, address(0x9), GAS
        );
        assertTrue(n != other.payNonce(INVOICE, seller, AMOUNT, SALT), "book");
        assertEq(
            n,
            keccak256(
                abi.encode(
                    keccak256("Ulak.Pay.oneway.v1"),
                    INVOICE,
                    seller,
                    AMOUNT,
                    SALT,
                    L1_ID,
                    MINTER,
                    BOOK,
                    address(gateway)
                )
            )
        );
    }

    function test_Pay_RejectsExpired() public {
        bytes32 nonce = gateway.payNonce(INVOICE, seller, AMOUNT, SALT);
        uint256 validBefore = block.timestamp + 60;
        bytes memory sig = _sign(buyerPk, address(gateway), AMOUNT, 0, validBefore, nonce);
        vm.warp(validBefore);
        vm.expectRevert("FiatTokenV2: authorization is expired");
        gateway.pay(INVOICE, seller, SALT, buyer, AMOUNT, 0, validBefore, nonce, sig);
    }

    function test_Pay_RejectsWrongSigner() public {
        bytes32 nonce = gateway.payNonce(INVOICE, seller, AMOUNT, SALT);
        uint256 validBefore = block.timestamp + 3600;
        uint256 otherPk = uint256(keccak256("someone else"));
        bytes memory sig = _sign(otherPk, address(gateway), AMOUNT, 0, validBefore, nonce);
        vm.expectRevert("FiatTokenV2: invalid signature");
        gateway.pay(INVOICE, seller, SALT, buyer, AMOUNT, 0, validBefore, nonce, sig);
    }

    function test_Pay_RejectsReuse() public {
        (bytes32 nonce, uint256 validBefore, bytes memory sig) = _authorize(INVOICE, AMOUNT, SALT);
        gateway.pay(INVOICE, seller, SALT, buyer, AMOUNT, 0, validBefore, nonce, sig);
        vm.expectRevert("FiatTokenV2: authorization is used or canceled");
        gateway.pay(INVOICE, seller, SALT, buyer, AMOUNT, 0, validBefore, nonce, sig);
    }

    /// @dev If Teleporter reverts, the whole call reverts: the authorization is not spent and the
    /// same signature still works afterwards.
    function test_Pay_TeleporterRevertDoesNotSpendAuthorization() public {
        (bytes32 nonce, uint256 validBefore, bytes memory sig) = _authorize(INVOICE, AMOUNT, SALT);
        bytes memory warpCode = WARP.code;
        vm.etch(WARP, address(new RevertingWarp()).code);
        vm.expectRevert("warp down");
        gateway.pay(INVOICE, seller, SALT, buyer, AMOUNT, 0, validBefore, nonce, sig);
        assertFalse(USDC.authorizationState(buyer, nonce));
        assertEq(_usdcBalance(address(gateway)), 0);

        vm.etch(WARP, warpCode);
        gateway.pay(INVOICE, seller, SALT, buyer, AMOUNT, 0, validBefore, nonce, sig);
        assertEq(_usdcBalance(address(gateway)), AMOUNT);
    }

    // ---- collateral -----------------------------------------------------------------

    function test_LockCollateral() public {
        _fund(owner, 5_000_000);
        vm.startPrank(owner);
        IERC20(address(USDC)).approve(address(gateway), 5_000_000);
        vm.expectEmit(address(gateway));
        emit CollateralLocked(5_000_000);
        gateway.lockCollateral(5_000_000);
        vm.stopPrank();
        assertEq(gateway.collateralUsdc6(), 5_000_000);
        assertEq(gateway.totalLockedUsdc6(), 5_000_000);
        assertEq(gateway.totalPaidUsdc6(), 0);
        assertEq(_usdcBalance(address(gateway)), 5_000_000);
        assertEq(warp.sentCount(), 0, "no message for collateral");
    }

    function test_LockCollateral_OnlyOwnerNonZero() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, buyer));
        vm.prank(buyer);
        gateway.lockCollateral(1);
        vm.expectRevert(UlakGateway.ZeroAmount.selector);
        vm.prank(owner);
        gateway.lockCollateral(0);
    }

    // ---- exit: only a message from the L1 releaser ----------------------------------

    /// @dev No owner/rescue/sweep exit exists: common names are not functions of the gateway.
    function test_NoOwnerExitFunctions() public {
        _pay(INVOICE, AMOUNT, SALT);
        string[6] memory sigs = [
            "withdraw()",
            "withdraw(uint256)",
            "rescue(address,uint256)",
            "sweep(address)",
            "rescueERC20(address,address,uint256)",
            "emergencyWithdraw()"
        ];
        for (uint256 i; i < sigs.length; ++i) {
            vm.prank(owner);
            (bool ok,) = address(gateway).call(
                abi.encodeWithSignature(sigs[i], owner, AMOUNT, address(USDC))
            );
            assertFalse(ok, sigs[i]);
        }
        assertEq(_usdcBalance(address(gateway)), AMOUNT);
    }

    function test_Release_ClosedWhileReleaserUnset() public {
        _pay(INVOICE, AMOUNT, SALT);
        vm.expectRevert(UlakGateway.ExitClosed.selector);
        vm.prank(FUJI_TELEPORTER);
        gateway.receiveTeleporterMessage(L1_ID, address(0), abi.encode(buyer, AMOUNT));
    }

    function test_SetL1Releaser_OnceOnlyOwnerNonZero() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, buyer));
        vm.prank(buyer);
        gateway.setL1Releaser(releaser);
        vm.startPrank(owner);
        vm.expectRevert(UlakGateway.InvalidConfig.selector);
        gateway.setL1Releaser(address(0));
        gateway.setL1Releaser(releaser);
        vm.expectRevert(UlakGateway.L1ReleaserAlreadySet.selector);
        gateway.setL1Releaser(makeAddr("other"));
        vm.stopPrank();
    }

    function test_Release_SourceChecks() public {
        _pay(INVOICE, AMOUNT, SALT);
        vm.prank(owner);
        gateway.setL1Releaser(releaser);
        bytes memory m = abi.encode(buyer, AMOUNT);

        vm.expectRevert(UlakGateway.NotTeleporter.selector);
        vm.prank(makeAddr("fakeMessenger"));
        gateway.receiveTeleporterMessage(L1_ID, releaser, m);

        vm.expectRevert(UlakGateway.WrongSourceChain.selector);
        vm.prank(FUJI_TELEPORTER);
        gateway.receiveTeleporterMessage(FUJI_C_ID, releaser, m);

        vm.expectRevert(UlakGateway.WrongOriginSender.selector);
        vm.prank(FUJI_TELEPORTER);
        gateway.receiveTeleporterMessage(L1_ID, makeAddr("impostor"), m);

        vm.expectRevert(UlakGateway.ExceedsLocked.selector);
        vm.prank(FUJI_TELEPORTER);
        gateway.receiveTeleporterMessage(L1_ID, releaser, abi.encode(buyer, AMOUNT + 1));

        vm.expectRevert(UlakGateway.ZeroAmount.selector);
        vm.prank(FUJI_TELEPORTER);
        gateway.receiveTeleporterMessage(L1_ID, releaser, abi.encode(buyer, 0));
    }

    function test_Release_PaysOutAndReducesLocked() public {
        _pay(INVOICE, AMOUNT, SALT);
        vm.prank(owner);
        gateway.setL1Releaser(releaser);
        address to = makeAddr("refundee");
        vm.expectEmit(address(gateway));
        emit Released(to, 250_000);
        vm.prank(FUJI_TELEPORTER);
        gateway.receiveTeleporterMessage(L1_ID, releaser, abi.encode(to, 250_000));
        assertEq(_usdcBalance(to), 250_000);
        assertEq(gateway.totalReleasedUsdc6(), 250_000);
        assertEq(gateway.totalLockedUsdc6(), AMOUNT - 250_000);
        assertEq(_usdcBalance(address(gateway)), AMOUNT - 250_000);
    }
}
