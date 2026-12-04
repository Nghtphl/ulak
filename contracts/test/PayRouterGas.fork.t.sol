// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

// Gas of one `PayRouter.pay` on Fuji C-Chain, the transaction the platform key sends for a buyer.
// Runs against the REAL Fuji USDC, the REAL Fuji TeleporterRegistry / TeleporterMessenger and a
// REAL icm-contracts v1.0.9 ERC20TokenHome deployed in the fork. Only the Warp precompile is
// mocked (a fork cannot run it): its gas is added from the coreth source
// (graft/coreth/precompile/contracts/warp/contract.go): SendWarpMessageBase = LogGas + 3*LogTopicGas
// + 20,000 + WriteGasCostPerSlot = 41,500, plus LogDataGas (8) per input byte.
// The remote is registered by a pranked Teleporter delivery with no reserve imbalance, so the
// home treats it as collateralized (same code path as after addCollateral).
//
// Run: forge test --isolate --match-contract PayRouterGasForkTest -vv

import {Test, console2, Vm} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC20TokenHome} from "@ictt/TokenHome/ERC20TokenHome.sol";
import {IERC20TokenTransferrer} from "@ictt/interfaces/IERC20TokenTransferrer.sol";
import {
    TransferrerMessage,
    TransferrerMessageType,
    RegisterRemoteMessage
} from "@ictt/interfaces/ITokenTransferrer.sol";
import {PayRouter} from "../src/PayRouter.sol";
import {IFiatTokenV2} from "../src/interfaces/IFiatTokenV2.sol";

interface IFiatTokenAdminGas {
    function masterMinter() external view returns (address);
    function configureMinter(address minter, uint256 minterAllowedAmount) external returns (bool);
    function mint(address to, uint256 amount) external returns (bool);
    function RECEIVE_WITH_AUTHORIZATION_TYPEHASH() external view returns (bytes32);
}

contract PayRouterGasForkTest is Test {
    IFiatTokenV2 internal constant USDC = IFiatTokenV2(0x5425890298aed601595a70AB815c96711a31Bc65);
    address internal constant REGISTRY = 0xF86Cb19Ad8405AEFa7d09C778215D2Cb6eBfB228;
    address internal constant MESSENGER = 0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf;
    address internal constant WARP = 0x0200000000000000000000000000000000000005;
    bytes32 internal constant FUJI_C_ID =
        0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5;
    bytes32 internal constant L1_ID =
        0x15bae24fa3f828b4b5ebe4f98692bd0d5117b2f5a8c55e198a27f44fb24523c3;
    uint256 internal constant FORK_BLOCK = 62_048_439;

    uint256 internal constant WARP_SEND_BASE_GAS = 41_500;
    uint256 internal constant WARP_GAS_PER_BYTE = 8;

    address internal remote = makeAddr("nativeTokenRemote");
    address internal book = makeAddr("invoiceBook");
    address internal treasury = makeAddr("treasuryL1");
    address internal platform = makeAddr("platform");
    address internal seller = makeAddr("seller");
    uint256 internal buyerPk = uint256(keccak256("ulak.gas-test.buyer"));
    address internal buyer;

    ERC20TokenHome internal home;
    PayRouter internal router;

    function setUp() public {
        vm.createSelectFork(
            vm.envOr("FUJI_RPC_URL", string("https://api.avax-test.network/ext/bc/C/rpc")),
            FORK_BLOCK
        );
        buyer = vm.addr(buyerPk);
        vm.mockCall(WARP, abi.encodeWithSignature("getBlockchainID()"), abi.encode(FUJI_C_ID));
        vm.mockCall(
            WARP, abi.encodeWithSignature("sendWarpMessage(bytes)"), abi.encode(bytes32(uint256(1)))
        );

        home = new ERC20TokenHome(REGISTRY, address(this), 1, address(USDC), 6);
        vm.prank(MESSENGER);
        home.receiveTeleporterMessage(
            L1_ID,
            remote,
            abi.encode(
                TransferrerMessage({
                    messageType: TransferrerMessageType.REGISTER_REMOTE,
                    payload: abi.encode(
                        RegisterRemoteMessage({
                            initialReserveImbalance: 0,
                            homeTokenDecimals: 6,
                            remoteTokenDecimals: 18
                        })
                    )
                })
            )
        );

        router = new PayRouter(
            address(this),
            USDC,
            IERC20TokenTransferrer(address(home)),
            L1_ID,
            remote,
            book,
            treasury,
            310_000,
            162_000
        );

        IFiatTokenAdminGas admin = IFiatTokenAdminGas(address(USDC));
        vm.prank(admin.masterMinter());
        admin.configureMinter(address(this), 100_000_000);
        admin.mint(buyer, 100_000_000);
    }

    function _calldataGas(bytes memory data) internal pure returns (uint256 g) {
        for (uint256 i; i < data.length; ++i) {
            g += data[i] == 0 ? 4 : 16;
        }
    }

    function test_Gas_PayOnFuji() public {
        uint256 value = 7_000_000;
        bytes32 salt = keccak256("gas-salt");
        bytes32 nonce = router.payNonce(1, seller, value, salt);
        uint256 validBefore = block.timestamp + 1 hours;
        bytes32 structHash = keccak256(
            abi.encode(
                IFiatTokenAdminGas(address(USDC)).RECEIVE_WITH_AUTHORIZATION_TYPEHASH(),
                buyer,
                address(router),
                value,
                uint256(0),
                validBefore,
                nonce
            )
        );
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(
            buyerPk, keccak256(abi.encodePacked("\x19\x01", USDC.DOMAIN_SEPARATOR(), structHash))
        );
        bytes memory sig = abi.encodePacked(r, s, v);
        bytes memory txData = abi.encodeCall(
            PayRouter.pay, (1, seller, salt, buyer, value, 0, validBefore, nonce, sig)
        );

        vm.recordLogs();
        vm.prank(platform);
        uint256 g0 = gasleft();
        (bool ok,) = address(router).call(txData);
        uint256 execGas = g0 - gasleft();
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertTrue(ok, "pay failed");
        assertEq(IERC20(address(USDC)).balanceOf(address(home)), value);

        // TeleporterMessenger passes abi.encode(teleporterMessage) to sendWarpMessage. The
        // SendCrossChainMessage log data is abi.encode(message, feeInfo): the same bytes plus the
        // two-word feeInfo. Precompile input = selector + offset + length + padded bytes; counting
        // the selector too keeps the estimate on the high side.
        bytes32 sig0 = keccak256(
            "SendCrossChainMessage(bytes32,bytes32,(uint256,address,bytes32,address,uint256,address[],(uint256,address)[],bytes),(address,uint256))"
        );
        uint256 warpInputLen;
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter == MESSENGER && logs[i].topics[0] == sig0) {
                uint256 msgLen = logs[i].data.length - 64;
                warpInputLen = 4 + 32 + 32 + ((msgLen + 31) / 32) * 32;
            }
        }
        assertGt(warpInputLen, 0, "sendWarpMessage not called");
        uint256 warpGas = WARP_SEND_BASE_GAS + WARP_GAS_PER_BYTE * warpInputLen;
        uint256 intrinsic = 21_000 + _calldataGas(txData);
        uint256 total = intrinsic + execGas + warpGas;

        console2.log("intrinsic (21000 + calldata)        :", intrinsic);
        console2.log("execution (mocked warp)             :", execGas);
        console2.log("warp sendWarpMessage input bytes    :", warpInputLen);
        console2.log("warp precompile gas (coreth)        :", warpGas);
        console2.log("estimated gasUsed of one pay tx     :", total);
    }
}
