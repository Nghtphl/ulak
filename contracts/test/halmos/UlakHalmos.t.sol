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
