// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

// Shared setup for the one-way bridge fork tests: a Fuji fork with the REAL Circle USDC
// (FiatToken v2.2, EIP-3009) and the REAL Fuji TeleporterMessenger (0x253b…5fcf).
// MOCKED: the Warp precompile (0x0200..05) is etched with test/mocks/MockWarp.sol. The fork has
// no Warp precompile (it is native code in avalanchego), so TeleporterMessenger.sendCrossChainMessage
// would revert without it.

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IFiatTokenV2} from "../src/interfaces/IFiatTokenV2.sol";
import {MockWarp} from "./mocks/MockWarp.sol";

interface IFiatTokenAdminOneWay {
    function masterMinter() external view returns (address);
    function configureMinter(address minter, uint256 minterAllowedAmount) external returns (bool);
    function mint(address to, uint256 amount) external returns (bool);
    function RECEIVE_WITH_AUTHORIZATION_TYPEHASH() external view returns (bytes32);
}

abstract contract OneWayForkBase is Test {
    IFiatTokenV2 internal constant USDC = IFiatTokenV2(0x5425890298aed601595a70AB815c96711a31Bc65);
    address internal constant FUJI_TELEPORTER = 0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf;
    address internal constant WARP = 0x0200000000000000000000000000000000000005;
    bytes32 internal constant FUJI_C_ID =
        0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5;
    bytes32 internal constant L1_ID =
        0x15bae24fa3f828b4b5ebe4f98692bd0d5117b2f5a8c55e198a27f44fb24523c3;
    /// @dev Pinned for reproducibility (same block as the other fork tests).
    uint256 internal constant FORK_BLOCK = 62_048_439;

    MockWarp internal warp;
    uint256 internal buyerPk = uint256(keccak256("ulak.oneway.buyer"));
    address internal buyer;

    function _forkFuji() internal {
        vm.createSelectFork(
            vm.envOr("FUJI_RPC_URL", string("https://api.avax-test.network/ext/bc/C/rpc")),
            FORK_BLOCK
        );
        buyer = vm.addr(buyerPk);
        vm.etch(WARP, address(new MockWarp()).code);
        warp = MockWarp(WARP);
        warp.setChainOf(FUJI_TELEPORTER, FUJI_C_ID);
    }

    /// @dev Real USDC mint path: the master minter configures this test as a minter.
    function _fund(address to, uint256 amount) internal {
        IFiatTokenAdminOneWay admin = IFiatTokenAdminOneWay(address(USDC));
        vm.prank(admin.masterMinter());
        admin.configureMinter(address(this), amount);
        admin.mint(to, amount);
    }

    function _sign(
        uint256 pk,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce
    ) internal view returns (bytes memory) {
        bytes32 structHash = keccak256(
            abi.encode(
                IFiatTokenAdminOneWay(address(USDC)).RECEIVE_WITH_AUTHORIZATION_TYPEHASH(),
                vm.addr(pk),
                to,
                value,
                validAfter,
                validBefore,
                nonce
            )
        );
        bytes32 digest =
            keccak256(abi.encodePacked("\x19\x01", USDC.DOMAIN_SEPARATOR(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return abi.encodePacked(r, s, v);
    }

    function _usdcBalance(address a) internal view returns (uint256) {
        return IERC20(address(USDC)).balanceOf(a);
    }
}
