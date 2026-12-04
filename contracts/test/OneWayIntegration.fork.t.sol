// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

// End-to-end one-way bridge on a Fuji fork:
// UlakGateway.pay (REAL Fuji USDC, REAL Fuji TeleporterMessenger) -> Warp message ->
// a second REAL TeleporterMessenger standing in for the L1's -> UlakMinter -> InvoiceBook.
//
// MOCKED:
// - Warp precompile (test/mocks/MockWarp.sol): carries the message between the two messengers;
//   no BLS signatures (see OneWayForkBase).
// - nativeMinter precompile (test/mocks/MockNativeMinterPrecompile.sol): mints, keeps its allow
//   list and charges the subnet-evm gas.
// Both "chains" live in one EVM; the relayer is a plain address calling receiveCrossChainMessage.

import {Vm} from "forge-std/Vm.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {TeleporterMessenger} from "@teleporter/TeleporterMessenger.sol";
import {
    ITeleporterMessenger,
    TeleporterMessage,
    TeleporterMessageInput,
    TeleporterFeeInfo
} from "@teleporter/ITeleporterMessenger.sol";
import {KycGate} from "../src/KycGate.sol";
import {IKycGate} from "../src/interfaces/IKycGate.sol";
import {InvoiceBook} from "../src/InvoiceBook.sol";
import {UlakMinter} from "../src/UlakMinter.sol";
import {UlakGateway} from "../src/UlakGateway.sol";
import {MockNativeMinterPrecompile} from "./mocks/MockNativeMinterPrecompile.sol";
import {OneWayForkBase} from "./OneWayForkBase.sol";

contract OneWayIntegrationForkTest is OneWayForkBase {
    address internal constant NATIVE_MINTER = 0x0200000000000000000000000000000000000001;
    uint256 internal constant SCALE = 1e12;

    TeleporterMessenger internal l1Messenger;
    MockNativeMinterPrecompile internal nm;
    KycGate internal kyc;
    InvoiceBook internal book;
    UlakMinter internal minter;
    UlakGateway internal gateway;

    address internal owner = makeAddr("owner");
    address internal seller = makeAddr("seller");
    address internal platform = makeAddr("platform");
    address internal relayer = makeAddr("relayer");
    uint256 internal saltCounter;

    bytes32 internal constant FAILED_TOPIC = keccak256(
        "MessageExecutionFailed(bytes32,bytes32,(uint256,address,bytes32,address,uint256,address[],(uint256,address)[],bytes))"
    );

    function setUp() public {
        _forkFuji();
        vm.etch(NATIVE_MINTER, address(new MockNativeMinterPrecompile()).code);
        nm = MockNativeMinterPrecompile(NATIVE_MINTER);
        vm.deal(NATIVE_MINTER, 1e30);

        // "Ulak L1": its messenger, then InvoiceBook and UlakMinter (deploy order of deploy.sh).
        l1Messenger = new TeleporterMessenger();
        warp.setChainOf(address(l1Messenger), L1_ID);
        kyc = new KycGate(owner);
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

        // "C-Chain": the gateway, with the L1 addresses as immutables.
        gateway = new UlakGateway(
            owner,
            USDC,
            ITeleporterMessenger(FUJI_TELEPORTER),
            L1_ID,
            address(minter),
            address(book),
            300_000
        );

        // Back on the L1: wire the minter to the book and to the gateway.
        vm.startPrank(owner);
        book.setMinter(address(minter));
        minter.setGateway(address(gateway));
        kyc.setVerified(seller, true);
        kyc.setVerified(buyer, true);
        vm.stopPrank();

        _fund(buyer, 10_000_000);
    }

    function _invoice(uint128 amount) internal returns (uint256 id) {
        vm.prank(seller);
        id = book.createInvoice(amount, bytes32("INV"));
    }

    function _pay(uint256 pk, uint256 invoiceId, uint256 value) internal returns (bytes32 id) {
        bytes32 salt = keccak256(abi.encode("salt", ++saltCounter));
        bytes32 nonce = gateway.payNonce(invoiceId, seller, value, salt);
        uint256 validBefore = block.timestamp + 3600;
        bytes memory sig = _sign(pk, address(gateway), value, 0, validBefore, nonce);
        vm.prank(platform);
        id = gateway.pay(invoiceId, seller, salt, vm.addr(pk), value, 0, validBefore, nonce, sig);
    }

    /// @dev Relay the last Warp message into the L1 messenger, as the ICM relayer does.
    function _relayLast() internal {
        warp.setPending(warp.sentCount() - 1);
        vm.prank(relayer);
        l1Messenger.receiveCrossChainMessage(0, relayer);
    }

    /// @dev Teleporter's message ID hashes the messenger's own address. On real chains both
    /// messengers are at 0x253b…5fcf, so the ID is the same on both sides; here the L1 messenger
    /// is elsewhere, so its ID for the same message nonce is computed with its address.
    function _l1IdOfLast(bytes32 fujiId) internal view returns (bytes32) {
        TeleporterMessage memory m =
            abi.decode(warp.sentPayload(warp.sentCount() - 1), (TeleporterMessage));
        assertEq(
            fujiId,
            keccak256(abi.encode(FUJI_TELEPORTER, FUJI_C_ID, L1_ID, m.messageNonce)),
            "Fuji ID"
        );
        return l1Messenger.calculateMessageID(FUJI_C_ID, L1_ID, m.messageNonce);
    }

    function _checkSupply() internal view {
        assertEq(minter.totalMintedUsdc6(), gateway.totalPaidUsdc6(), "minted == paid");
        assertEq(address(book).balance, minter.totalMintedUsdc6() * SCALE, "book holds the mint");
        assertEq(nm.totalMinted(), minter.totalMintedUsdc6() * SCALE);
        assertEq(_usdcBalance(address(gateway)), gateway.totalLockedUsdc6(), "USDC locked");
    }

    function test_E2E_PartialThenFull() public {
        uint256 id = _invoice(1_000_000);
        bytes32 m1 = _pay(buyerPk, id, 600_000);
        _relayLast();
        assertTrue(l1Messenger.messageReceived(_l1IdOfLast(m1)), "same message nonce on L1");
        InvoiceBook.Invoice memory inv = book.getInvoice(id);
        assertEq(uint8(inv.status), uint8(InvoiceBook.Status.Partial));
        assertEq(inv.paidUsdc6, 600_000);

        _pay(buyerPk, id, 400_000);
        _relayLast();
        inv = book.getInvoice(id);
        assertEq(uint8(inv.status), uint8(InvoiceBook.Status.Paid));
        assertEq(book.sellerBalanceUsdc6(seller), 1_000_000);
        _checkSupply();

        // Seller is paid out on the L1.
        vm.prank(seller);
        book.withdraw();
        assertEq(seller.balance, 1_000_000 * SCALE);
    }

    function test_E2E_FullInOnePayment() public {
        uint256 id = _invoice(2_500_000);
        _pay(buyerPk, id, 2_500_000);
        _relayLast();
        assertEq(uint8(book.getInvoice(id).status), uint8(InvoiceBook.Status.Paid));
        _checkSupply();
    }

    function test_E2E_OverpaymentQueuesRefund() public {
        uint256 id = _invoice(1_000_000);
        _pay(buyerPk, id, 1_300_000);
        _relayLast();
        assertEq(book.sellerBalanceUsdc6(seller), 1_000_000);
        InvoiceBook.Refund memory r = book.getRefund(0);
        assertEq(r.buyer, buyer);
        assertEq(r.amountUsdc6, 300_000);
        assertEq(uint8(r.reason), uint8(InvoiceBook.RefundReason.Overpayment));
        _checkSupply();
    }

    function test_E2E_UnverifiedBuyerQueuesRefund() public {
        uint256 strangerPk = uint256(keccak256("stranger"));
        _fund(vm.addr(strangerPk), 1_000_000);
        uint256 id = _invoice(1_000_000);
        _pay(strangerPk, id, 500_000);
        _relayLast();
        assertEq(book.sellerBalanceUsdc6(seller), 0);
        assertEq(uint8(book.getRefund(0).reason), uint8(InvoiceBook.RefundReason.BuyerNotVerified));
        _checkSupply();
    }

    /// @dev A delivery that runs out of gas is stored by Teleporter as failed (nothing minted);
    /// anyone can run it again with retryMessageExecution, which uses all the gas it is given.
    function test_E2E_OutOfGasDeliveryIsRetried() public {
        uint256 id = _invoice(1_000_000);
        bytes32 msgId = _l1IdOfLast(_pay(buyerPk, id, 1_000_000));
        nm.setExtraGas(400_000); // the delivery now needs more than requiredGasLimit

        vm.recordLogs();
        _relayLast();
        TeleporterMessage memory failed = _failedMessage(vm.getRecordedLogs(), msgId);
        assertTrue(l1Messenger.messageReceived(msgId), "received, execution failed");
        assertEq(minter.totalMintedUsdc6(), 0, "nothing minted");
        assertEq(uint8(book.getInvoice(id).status), uint8(InvoiceBook.Status.Open));

        address anyone = makeAddr("anyone");
        vm.prank(anyone);
        l1Messenger.retryMessageExecution{gas: 2_000_000}(FUJI_C_ID, failed);
        assertEq(uint8(book.getInvoice(id).status), uint8(InvoiceBook.Status.Paid));
        _checkSupply();

        vm.expectRevert("TeleporterMessenger: message not found");
        l1Messenger.retryMessageExecution(FUJI_C_ID, failed);
    }

    /// @dev Same for a delivery that fails because the minter is not allowed to mint yet.
    function test_E2E_FailedBeforeMintPermissionIsRetried() public {
        nm.setEnabled(address(minter), false);
        uint256 id = _invoice(1_000_000);
        bytes32 msgId = _l1IdOfLast(_pay(buyerPk, id, 700_000));
        vm.recordLogs();
        _relayLast();
        TeleporterMessage memory failed = _failedMessage(vm.getRecordedLogs(), msgId);
        assertEq(address(book).balance, 0);

        nm.setEnabled(address(minter), true);
        l1Messenger.retryMessageExecution(FUJI_C_ID, failed);
        assertEq(book.getInvoice(id).paidUsdc6, 700_000);
        _checkSupply();
    }

    /// @dev A message from another C-Chain sender to the minter executes and fails the source
    /// check: Teleporter keeps it as failed, nothing is minted.
    function test_E2E_ForeignSenderCannotMint() public {
        address attacker = makeAddr("attacker");
        warp.setChainOf(FUJI_TELEPORTER, FUJI_C_ID);
        vm.prank(attacker);
        ITeleporterMessenger(FUJI_TELEPORTER)
            .sendCrossChainMessage(
                _input(abi.encode(uint256(1), seller, attacker, uint256(5_000_000)))
            );
        vm.recordLogs();
        _relayLast();
        Vm.Log[] memory logs = vm.getRecordedLogs();
        bool failedSeen;
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].topics[0] == FAILED_TOPIC) failedSeen = true;
        }
        assertTrue(failedSeen, "MessageExecutionFailed");
        assertEq(minter.totalMintedUsdc6(), 0);
        assertEq(nm.totalMinted(), 0);
    }

    function _input(bytes memory message) internal view returns (TeleporterMessageInput memory) {
        return TeleporterMessageInput({
            destinationBlockchainID: L1_ID,
            destinationAddress: address(minter),
            feeInfo: TeleporterFeeInfo({feeTokenAddress: address(0), amount: 0}),
            requiredGasLimit: 300_000,
            allowedRelayerAddresses: new address[](0),
            message: message
        });
    }

    function _failedMessage(Vm.Log[] memory logs, bytes32 msgId)
        internal
        view
        returns (TeleporterMessage memory m)
    {
        for (uint256 i; i < logs.length; ++i) {
            if (
                logs[i].emitter == address(l1Messenger) && logs[i].topics[0] == FAILED_TOPIC
                    && logs[i].topics[1] == msgId
            ) {
                return abi.decode(logs[i].data, (TeleporterMessage));
            }
        }
        revert("no MessageExecutionFailed");
    }
}
