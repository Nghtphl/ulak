// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

// Sizes `requiredGasLimit` for PayRouter (M-1). Runs the REAL NativeTokenRemote and
// TeleporterRegistry from icm-contracts v1.0.9; only these are mocked:
// - Warp precompile (0x0200..05): getBlockchainID() returns the L1 ID (what the L1 returns).
// - nativeMinter precompile (0x0200..01): a no-op contract; the minted value is pre-funded with
//   vm.deal. The real precompile charges MintGasCost (30,000) + NativeCoinMintedEventGasCost
//   (1,756) inside the call (subnet-evm precompile/contracts/nativeminter), added below.
// - TeleporterMessenger: MessengerHarness, etched at the registered messenger address, calls
//   receiveTeleporterMessage with exactly `requiredGasLimit` gas, like
//   TeleporterMessenger._handleInitialMessageExecution / _tryExecuteMessage.
//
// Run with --isolate (each attempt is its own transaction, cold storage):
//   forge test --isolate --match-contract RemoteDeliveryGasTest -vv

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {NativeTokenRemote} from "@ictt/TokenRemote/NativeTokenRemote.sol";
import {TokenRemoteSettings} from "@ictt/TokenRemote/interfaces/ITokenRemote.sol";
import {
    TransferrerMessage,
    TransferrerMessageType,
    SingleHopCallMessage
} from "@ictt/interfaces/ITokenTransferrer.sol";
import {
    TeleporterRegistry,
    ProtocolRegistryEntry
} from "@teleporter/registry/TeleporterRegistry.sol";
import {KycGate} from "../src/KycGate.sol";
import {IKycGate} from "../src/interfaces/IKycGate.sol";
import {InvoiceBook} from "../src/InvoiceBook.sol";

/// @notice TEST: no-op stand-in for the nativeMinter precompile.
contract MockNativeMinter {
    function mintNativeCoin(address, uint256) external {}
}

/// @notice TEST: stand-in for TeleporterMessenger's exact-gas execution of a message.
contract MessengerHarness {
    function execute(
        address destination,
        uint256 requiredGasLimit,
        bytes32 sourceBlockchainID,
        address originSender,
        bytes calldata message
    ) external returns (bool success) {
        require(gasleft() >= requiredGasLimit, "TeleporterMessenger: insufficient gas");
        bytes memory payload = abi.encodeWithSignature(
            "receiveTeleporterMessage(bytes32,address,bytes)",
            sourceBlockchainID,
            originSender,
            message
        );
        assembly {
            success := call(
                requiredGasLimit,
                destination,
                0,
                add(payload, 0x20),
                mload(payload),
                0,
                0
            )
        }
    }
}

contract RemoteDeliveryGasTest is Test {
    address internal constant WARP = 0x0200000000000000000000000000000000000005;
    address internal constant NATIVE_MINTER = 0x0200000000000000000000000000000000000001;
    bytes32 internal constant HOME_ID =
        0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5;
    bytes32 internal constant L1_ID =
        0x15bae24fa3f828b4b5ebe4f98692bd0d5117b2f5a8c55e198a27f44fb24523c3;
    /// @dev Charged inside the real mint precompile, absent from the mock.
    uint256 internal constant MINT_PRECOMPILE_GAS = 30_000 + 1756;

    /// @dev recipientGasLimit = worst receiveTokens path (ReceiveTokensGasTest, 123,932) x 1.3,
    /// rounded up.
    uint256 internal constant RECIPIENT_GAS = 162_000;
    /// @dev The requiredGasLimit PayRouter is configured with (see test_Gas_RequiredGasLimit).
    uint256 internal constant REQUIRED_GAS = 310_000;

    KycGate internal kyc;
    NativeTokenRemote internal remote;
    InvoiceBook internal book;
    MessengerHarness internal messenger;

    address internal owner = makeAddr("owner");
    address internal tokenHome = makeAddr("tokenHome");
    address internal router = makeAddr("payRouter");
    address internal treasury = makeAddr("treasury");
    address internal seller = makeAddr("seller");
    address internal buyer = makeAddr("buyer");

    function setUp() public {
        vm.etch(WARP, hex"00");
        vm.mockCall(WARP, abi.encodeWithSignature("getBlockchainID()"), abi.encode(L1_ID));
        vm.etch(NATIVE_MINTER, address(new MockNativeMinter()).code);

        address messengerAddr = makeAddr("teleporterMessenger");
        vm.etch(messengerAddr, address(new MessengerHarness()).code);
        messenger = MessengerHarness(messengerAddr);

        ProtocolRegistryEntry[] memory entries = new ProtocolRegistryEntry[](1);
        entries[0] = ProtocolRegistryEntry({version: 1, protocolAddress: messengerAddr});
        TeleporterRegistry registry = new TeleporterRegistry(entries);

        remote = new NativeTokenRemote(
            TokenRemoteSettings({
                teleporterRegistryAddress: address(registry),
                teleporterManager: owner,
                minTeleporterVersion: 1,
                tokenHomeBlockchainID: HOME_ID,
                tokenHomeAddress: tokenHome,
                tokenHomeDecimals: 6
            }),
            "USDC",
            5e18,
            0
        );

        kyc = new KycGate(owner);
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
        vm.startPrank(owner);
        book.setPayRouter(router);
        kyc.setVerified(seller, true);
        kyc.setVerified(buyer, true);
        vm.stopPrank();
    }

    function _message(uint256 invoiceId, uint256 usdc6) internal view returns (bytes memory) {
        return abi.encode(
            TransferrerMessage({
                messageType: TransferrerMessageType.SINGLE_HOP_CALL,
                payload: abi.encode(
                    SingleHopCallMessage({
                        sourceBlockchainID: HOME_ID,
                        originTokenTransferrerAddress: tokenHome,
                        originSenderAddress: router,
                        recipientContract: address(book),
                        amount: usdc6 * 1e12,
                        recipientPayload: abi.encode(invoiceId, seller, buyer),
                        recipientGasLimit: RECIPIENT_GAS,
                        fallbackRecipient: treasury
                    })
                )
            })
        );
    }

    /// @dev One delivery; true only if the message executed AND InvoiceBook got the money (a
    /// recipient that ran out of gas would send it to the treasury instead).
    function _deliver(uint256 invoiceId, uint256 usdc6, uint256 requiredGas)
        internal
        returns (bool)
    {
        vm.deal(address(remote), usdc6 * 1e12); // what the mint precompile would do
        uint256 before = address(book).balance;
        bool ok = messenger.execute(
            address(remote), requiredGas, HOME_ID, tokenHome, _message(invoiceId, usdc6)
        );
        return ok && address(book).balance == before + usdc6 * 1e12;
    }

    function _minRequired(uint256 invoiceId, uint256 usdc6) internal returns (uint256) {
        uint256 lo = RECIPIENT_GAS;
        uint256 hi = 1_000_000;
        while (lo < hi) {
            uint256 mid = (lo + hi) / 2;
            uint256 snap = vm.snapshotState();
            bool ok = _deliver(invoiceId, usdc6, mid);
            vm.revertToState(snap);
            if (ok) hi = mid;
            else lo = mid + 1;
        }
        return lo;
    }

    /// @dev Worst case: first delivery ever (remote flips isRegistered/isCollateralized, first
    /// _totalMinted write) carrying an overpayment on fresh InvoiceBook state.
    function test_Gas_RequiredGasLimit() public {
        vm.prank(seller);
        uint256 id = book.createInvoice(12_000_000, bytes32("INV"));

        uint256 minWithMock = _minRequired(id, 15_000_000);
        uint256 minReal = minWithMock + MINT_PRECOMPILE_GAS;
        // Everything the remote spends besides the recipient call (Teleporter app checks, decode,
        // mint, CallUtils, events). Conservative: assumes the recipient may use all of its limit.
        uint256 overhead = minReal - RECIPIENT_GAS;
        uint256 recommended = (((overhead * 13) / 10 + RECIPIENT_GAS) * 64) / 63;

        console2.log("recipientGasLimit                     :", RECIPIENT_GAS);
        console2.log("min requiredGasLimit (mock minter)    :", minWithMock);
        console2.log("min requiredGasLimit (+mint precompile):", minReal);
        console2.log("remote overhead incl. mint            :", overhead);
        console2.log("recommended ((overhead*1.3 + recipient) * 64/63):", recommended);

        assertGt(minReal, RECIPIENT_GAS);
        assertLe(recommended, REQUIRED_GAS, "configured requiredGasLimit below recommendation");
    }

    /// @dev With PayRouter's configured limits the worst-case delivery pays the invoice.
    function test_ConfiguredLimitsDeliverWorstCase() public {
        vm.prank(seller);
        uint256 id = book.createInvoice(12_000_000, bytes32("INV"));
        assertTrue(_deliver(id, 15_000_000, REQUIRED_GAS - MINT_PRECOMPILE_GAS));
        assertEq(uint8(book.getInvoice(id).status), uint8(InvoiceBook.Status.Paid));
        assertEq(book.getRefund(0).amountUsdc6, 3_000_000);
        assertTrue(remote.getIsCollateralized());
    }
}
