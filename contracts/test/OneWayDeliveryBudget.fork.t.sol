// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

// What one relayer delivery to the Ulak L1 costs, to size the relayer's L1 balance.
// Forks the LIVE Ulak L1 and calls receiveCrossChainMessage on the REAL L1 TeleporterMessenger
// predeploy (0x253b…5fcf; its bytecode differs from the v1.0.9 build used in the other tests),
// which runs the real UlakMinter + InvoiceBook on the worst path (first delivery, overpayment).
//
// MOCKED (a fork has no precompiles, they are native code in the node):
// - Warp (0x0200..05): MockWarp. Its getVerifiedWarpMessage reads the payload from storage, which
//   costs MORE than the real precompile, so the measured execution is an upper bound.
// - nativeMinter (0x0200..01): a no-op plus vm.deal; its real cost (30,000 + 1,756) is added.
// Not executed but charged by the node, added from source (avalanchego v1.15.0,
// graft/subnet-evm/precompile/contracts/warp/contract.go, pre-Granite = the higher schedule):
//   predicate gas = 200,000 + 3,200 per 32-byte chunk + 500 per signer;
//   access list = 2,400 per address + 1,900 per storage key (one key per chunk); intrinsic 21,000.
//
// Run: forge test --isolate --match-contract OneWayDeliveryBudgetForkTest -vv
// Skipped unless L1_RPC_URL is set.

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {
    ITeleporterMessenger,
    TeleporterMessage,
    TeleporterMessageReceipt
} from "@teleporter/ITeleporterMessenger.sol";
import {KycGate} from "../src/KycGate.sol";
import {IKycGate} from "../src/interfaces/IKycGate.sol";
import {InvoiceBook} from "../src/InvoiceBook.sol";
import {UlakMinter} from "../src/UlakMinter.sol";
import {MockWarp} from "./mocks/MockWarp.sol";
import {NoopNativeMinterGas} from "./OneWayGas.t.sol";

contract OneWayDeliveryBudgetForkTest is Test {
    address internal constant L1_TELEPORTER = 0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf;
    address internal constant WARP = 0x0200000000000000000000000000000000000005;
    address internal constant NATIVE_MINTER = 0x0200000000000000000000000000000000000001;
    bytes32 internal constant FUJI_C_ID =
        0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5;
    bytes32 internal constant L1_ID =
        0x15bae24fa3f828b4b5ebe4f98692bd0d5117b2f5a8c55e198a27f44fb24523c3;
    uint256 internal constant REQUIRED_GAS = 260_000;
    uint256 internal constant MINT_PRECOMPILE_GAS = 30_000 + 1756;
    /// @dev platform.getCurrentValidators on Fuji P-Chain, 2026-12-04: 76. Upper bound on signers.
    uint256 internal constant MAX_SIGNERS = 76;

    bool internal enabled;
    address internal owner = makeAddr("owner");
    address internal gateway = makeAddr("gateway");
    address internal seller = makeAddr("seller");
    address internal buyer = makeAddr("buyer");
    address internal relayer = makeAddr("relayer");
    InvoiceBook internal book;
    UlakMinter internal minter;
    uint256 internal invoiceId;
    uint256 internal payloadLength;

    function setUp() public {
        string memory rpc = vm.envOr("L1_RPC_URL", string(""));
        if (bytes(rpc).length == 0) return;
        enabled = true;
        vm.createSelectFork(rpc);
        assertGt(L1_TELEPORTER.code.length, 0, "L1 messenger predeploy");

        vm.etch(WARP, address(new MockWarp()).code);
        vm.etch(NATIVE_MINTER, address(new NoopNativeMinterGas()).code);
        MockWarp warp = MockWarp(WARP);
        address fujiMessenger = makeAddr("fujiMessenger");
        warp.setChainOf(L1_TELEPORTER, L1_ID);
        warp.setChainOf(fujiMessenger, FUJI_C_ID);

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
        minter = new UlakMinter(owner, L1_TELEPORTER, FUJI_C_ID, book);
        vm.startPrank(owner);
        book.setMinter(address(minter));
        minter.setGateway(gateway);
        kyc.setVerified(seller, true);
        kyc.setVerified(buyer, true);
        vm.stopPrank();
        vm.prank(seller);
        invoiceId = book.createInvoice(12_000_000, bytes32("INV"));
        vm.deal(address(minter), 15_000_000 * 1e12); // what the mint precompile would do

        bytes memory payload = abi.encode(
            TeleporterMessage({
                messageNonce: 1,
                originSenderAddress: gateway,
                destinationBlockchainID: L1_ID,
                destinationAddress: address(minter),
                requiredGasLimit: REQUIRED_GAS,
                allowedRelayerAddresses: new address[](0),
                receipts: new TeleporterMessageReceipt[](0),
                message: abi.encode(invoiceId, seller, buyer, uint256(15_000_000))
            })
        );
        payloadLength = payload.length;
        vm.prank(fujiMessenger);
        warp.sendWarpMessage(payload);
        warp.setPending(0);
    }

    /// @dev Size of the signed Warp message carried in the access list, from avalanchego's codec:
    /// AddressedCall(codec 2, type 4, source address 4+20, payload 4+n), UnsignedMessage(codec 2,
    /// networkID 4, sourceChainID 32, payload 4+m), BitSetSignature(type 4, bitset 4+ceil(v/8),
    /// BLS signature 96). Packed with a 0xff delimiter and padded to 32-byte chunks.
    function _predicateChunks() internal view returns (uint256) {
        uint256 addressedCall = 2 + 4 + (4 + 20) + (4 + payloadLength);
        uint256 unsigned = 2 + 4 + 32 + (4 + addressedCall);
        uint256 signed = unsigned + 4 + (4 + (MAX_SIGNERS + 7) / 8) + 96;
        return (signed + 1 + 31) / 32;
    }

    function test_Budget_OneDelivery() public {
        if (!enabled) return;
        uint256 before = gasleft();
        vm.prank(relayer);
        ITeleporterMessenger(L1_TELEPORTER).receiveCrossChainMessage(0, relayer);
        uint256 execution = before - gasleft() + MINT_PRECOMPILE_GAS;

        assertEq(uint8(book.getInvoice(invoiceId).status), uint8(InvoiceBook.Status.Paid));
        assertEq(address(book).balance, 15_000_000 * 1e12, "delivered, not stored as failed");

        uint256 chunks = _predicateChunks();
        uint256 predicate = 200_000 + 3_200 * chunks + 500 * MAX_SIGNERS;
        uint256 accessList = 2_400 + 1_900 * chunks;
        uint256 calldataGas = 16 * (4 + 64); // receiveCrossChainMessage(uint32,address), all nonzero
        uint256 total = 21_000 + calldataGas + accessList + predicate + execution;

        console2.log("teleporter message payload bytes   :", payloadLength);
        console2.log("signed warp message chunks (32 B)  :", chunks);
        console2.log("execution (real L1 messenger + mint):", execution);
        console2.log("warp predicate gas (pre-Granite)   :", predicate);
        console2.log("access list gas                    :", accessList);
        console2.log("intrinsic + calldata               :", 21_000 + calldataGas);
        console2.log("TOTAL gas per delivery (upper bound):", total);
    }
}
