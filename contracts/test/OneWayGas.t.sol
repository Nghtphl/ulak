// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

// Sizes UlakGateway.MIN_REQUIRED_GAS: the gas Teleporter gives UlakMinter.receiveTeleporterMessage.
// Runs the real UlakMinter + InvoiceBook; only these are mocked:
// - nativeMinter precompile (0x0200..01): a no-op; the minted value is pre-funded with vm.deal.
//   The real precompile charges MintGasCost (30,000) + NativeCoinMintedEventGasCost (1,756)
//   inside the call (subnet-evm precompile/contracts/nativeminter); added below.
// - TeleporterMessenger: MinterMessengerHarness, etched at the messenger address, calls
//   receiveTeleporterMessage with exactly `requiredGasLimit` gas, like
//   TeleporterMessenger._handleInitialMessageExecution / _tryExecuteMessage.
//
// Run with --isolate (each attempt is its own transaction, cold storage):
//   forge test --isolate --match-contract OneWayGasTest -vv

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {KycGate} from "../src/KycGate.sol";
import {IKycGate} from "../src/interfaces/IKycGate.sol";
import {InvoiceBook} from "../src/InvoiceBook.sol";
import {UlakMinter} from "../src/UlakMinter.sol";
import {UlakGateway} from "../src/UlakGateway.sol";
import {IFiatTokenV2} from "../src/interfaces/IFiatTokenV2.sol";
import {ITeleporterMessenger} from "@teleporter/ITeleporterMessenger.sol";

contract NoopNativeMinterGas {
    function mintNativeCoin(address, uint256) external {}
}

contract MinterMessengerHarness {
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

contract OneWayGasTest is Test {
    address internal constant NATIVE_MINTER = 0x0200000000000000000000000000000000000001;
    address internal constant TELEPORTER = 0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf;
    bytes32 internal constant FUJI_C_ID =
        0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5;
    uint256 internal constant MINT_PRECOMPILE_GAS = 30_000 + 1756;

    address internal owner = makeAddr("owner");
    address internal gateway = makeAddr("gateway");
    address internal seller = makeAddr("seller");
    address internal buyer = makeAddr("buyer");

    MinterMessengerHarness internal messenger;
    KycGate internal kyc;
    InvoiceBook internal book;
    UlakMinter internal minter;

    function setUp() public {
        vm.etch(NATIVE_MINTER, address(new NoopNativeMinterGas()).code);
        vm.etch(TELEPORTER, address(new MinterMessengerHarness()).code);
        messenger = MinterMessengerHarness(TELEPORTER);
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
        minter = new UlakMinter(owner, TELEPORTER, FUJI_C_ID, book);
        vm.startPrank(owner);
        book.setMinter(address(minter));
        minter.setGateway(gateway);
        kyc.setVerified(seller, true);
        kyc.setVerified(buyer, true);
        vm.stopPrank();
    }

    /// @dev One delivery; true only if it executed AND InvoiceBook got the money.
    function _deliver(uint256 invoiceId, uint256 usdc6, uint256 gasLimit) internal returns (bool) {
        vm.deal(address(minter), usdc6 * 1e12); // what the mint precompile would do
        uint256 before = address(book).balance;
        bool ok = messenger.execute(
            address(minter),
            gasLimit,
            FUJI_C_ID,
            gateway,
            abi.encode(invoiceId, seller, buyer, usdc6)
        );
        return ok && address(book).balance == before + usdc6 * 1e12;
    }

    function _minGas(uint256 invoiceId, uint256 usdc6) internal returns (uint256) {
        uint256 lo = 10_000;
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

    /// @dev Worst case: first delivery ever (first totalMintedUsdc6 write, first seller credit,
    /// first refund slot) carrying an overpayment, so both PaymentApplied and RefundQueued run.
    function test_Gas_MinRequiredGas() public {
        vm.prank(seller);
        uint256 id = book.createInvoice(12_000_000, bytes32("INV"));
        uint256 measured = _minGas(id, 15_000_000);
        uint256 worst = measured + MINT_PRECOMPILE_GAS;
        uint256 recommended = (worst * 13 + 9) / 10; // +30%, rounded up
        console2.log("min gas, mock minter              :", measured);
        console2.log("worst path incl. mint precompile  :", worst);
        console2.log("+30%                              :", recommended);
        console2.log("UlakGateway.MIN_REQUIRED_GAS      :", _gatewayMin());
        assertGe(_gatewayMin(), recommended, "MIN_REQUIRED_GAS below worst path + 30%");
    }

    /// @dev Cheaper paths stay below the worst case (unverified buyer, exact payment).
    function test_Gas_OtherPathsBelowWorst() public {
        vm.prank(seller);
        uint256 id = book.createInvoice(12_000_000, bytes32("INV"));
        uint256 worst = _minGas(id, 15_000_000);
        assertLe(_minGas(id, 12_000_000), worst, "exact payment");
        vm.prank(owner);
        kyc.setVerified(buyer, false);
        assertLe(_minGas(id, 1_000_000), worst, "unverified buyer");
    }

    /// @dev At MIN_REQUIRED_GAS the worst-case delivery pays the invoice.
    function test_MinRequiredGasDeliversWorstCase() public {
        vm.prank(seller);
        uint256 id = book.createInvoice(12_000_000, bytes32("INV"));
        assertTrue(_deliver(id, 15_000_000, _gatewayMin() - MINT_PRECOMPILE_GAS));
        assertEq(uint8(book.getInvoice(id).status), uint8(InvoiceBook.Status.Paid));
        assertEq(book.getRefund(0).amountUsdc6, 3_000_000);
    }

    function _gatewayMin() internal returns (uint256) {
        UlakGateway g = new UlakGateway(
            owner,
            IFiatTokenV2(address(1)),
            ITeleporterMessenger(address(1)),
            bytes32(uint256(1)),
            address(1),
            address(1),
            1_000_000
        );
        return g.MIN_REQUIRED_GAS();
    }
}
