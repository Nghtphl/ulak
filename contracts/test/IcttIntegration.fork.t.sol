// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

// End-to-end ICTT flow with the REAL icm-contracts v1.0.9 ERC20TokenHome and NativeTokenRemote,
// the REAL Fuji USDC (EIP-3009) and our PayRouter / InvoiceBook / KycGate, on a Fuji fork.
//
// MOCKED (both "chains" live in one EVM):
// - TeleporterMessenger: MockTeleporterMessenger stores sent messages and delivers them with
//   exactly requiredGasLimit gas (the relayer + destination messenger). Registered in a real
//   TeleporterRegistry.
// - Warp precompile getBlockchainID(): returns the Fuji C-Chain ID while the home is deployed and
//   the L1 ID while the remote is deployed (each stores it at initialization).
// - nativeMinter precompile: a no-op; the minted amount is pre-funded with vm.deal.
//
// Flow: registerWithHome -> addCollateral -> PayRouter.pay -> sendAndCall delivery ->
// InvoiceBook.receiveTokens -> PaymentApplied; refund through the real remote's send
// validation back to the buyer's USDC on C-Chain; and the fallback to TREASURY_L1 when
// receiveTokens reverts.

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC20TokenHome} from "@ictt/TokenHome/ERC20TokenHome.sol";
import {NativeTokenRemote} from "@ictt/TokenRemote/NativeTokenRemote.sol";
import {TokenRemoteSettings} from "@ictt/TokenRemote/interfaces/ITokenRemote.sol";
import {RemoteTokenTransferrerSettings} from "@ictt/TokenHome/interfaces/ITokenHome.sol";
import {TeleporterFeeInfo} from "@teleporter/ITeleporterMessenger.sol";
import {IERC20TokenTransferrer} from "@ictt/interfaces/IERC20TokenTransferrer.sol";
import {
    TeleporterRegistry,
    ProtocolRegistryEntry
} from "@teleporter/registry/TeleporterRegistry.sol";
import {KycGate} from "../src/KycGate.sol";
import {IKycGate} from "../src/interfaces/IKycGate.sol";
import {InvoiceBook} from "../src/InvoiceBook.sol";
import {PayRouter} from "../src/PayRouter.sol";
import {IFiatTokenV2} from "../src/interfaces/IFiatTokenV2.sol";
import {MockTeleporterMessenger} from "./mocks/MockTeleporterMessenger.sol";

interface IFiatTokenAdminIntegration {
    function masterMinter() external view returns (address);
    function configureMinter(address minter, uint256 minterAllowedAmount) external returns (bool);
    function mint(address to, uint256 amount) external returns (bool);
    function RECEIVE_WITH_AUTHORIZATION_TYPEHASH() external view returns (bytes32);
}

contract NoopNativeMinter {
    function mintNativeCoin(address, uint256) external {}
}

contract IcttIntegrationForkTest is Test {
    IFiatTokenV2 internal constant USDC = IFiatTokenV2(0x5425890298aed601595a70AB815c96711a31Bc65);
    address internal constant WARP = 0x0200000000000000000000000000000000000005;
    address internal constant NATIVE_MINTER = 0x0200000000000000000000000000000000000001;
    bytes32 internal constant FUJI_C_ID =
        0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5;
    bytes32 internal constant L1_ID =
        0x15bae24fa3f828b4b5ebe4f98692bd0d5117b2f5a8c55e198a27f44fb24523c3;
    uint256 internal constant FORK_BLOCK = 62_048_439;
    uint256 internal constant SCALE = 1e12;
    uint256 internal constant RESERVE_IMBALANCE = 5e18; // 5 native = 5 USDC of collateral
    uint256 internal constant REQUIRED_GAS = 310_000;
    uint256 internal constant RECIPIENT_GAS = 162_000;

    MockTeleporterMessenger internal messenger;
    ERC20TokenHome internal home;
    NativeTokenRemote internal remote;
    KycGate internal kyc;
    InvoiceBook internal book;
    PayRouter internal router;

    address internal owner = makeAddr("owner");
    address internal operator = makeAddr("operator");
    address internal treasury = makeAddr("treasuryL1");
    address internal platform = makeAddr("platform");
    address internal seller = makeAddr("seller");
    uint256 internal buyerPk = uint256(keccak256("ulak.integration.buyer"));
    address internal buyer;

    function setUp() public {
        vm.createSelectFork(
            vm.envOr("FUJI_RPC_URL", string("https://api.avax-test.network/ext/bc/C/rpc")),
            FORK_BLOCK
        );
        buyer = vm.addr(buyerPk);
        vm.etch(NATIVE_MINTER, address(new NoopNativeMinter()).code);

        messenger = new MockTeleporterMessenger();
        _setChain(FUJI_C_ID);
        ProtocolRegistryEntry[] memory entries = new ProtocolRegistryEntry[](1);
        entries[0] = ProtocolRegistryEntry({version: 1, protocolAddress: address(messenger)});
        TeleporterRegistry registry = new TeleporterRegistry(entries);

        // "C-Chain"
        home = new ERC20TokenHome(address(registry), owner, 1, address(USDC), 6);
        messenger.setChainOf(address(home), FUJI_C_ID);

        // "Ulak L1"
        _setChain(L1_ID);
        remote = new NativeTokenRemote(
            TokenRemoteSettings({
                teleporterRegistryAddress: address(registry),
                teleporterManager: owner,
                minTeleporterVersion: 1,
                tokenHomeBlockchainID: FUJI_C_ID,
                tokenHomeAddress: address(home),
                tokenHomeDecimals: 6
            }),
            "USDC",
            RESERVE_IMBALANCE,
            0
        );
        messenger.setChainOf(address(remote), L1_ID);

        kyc = new KycGate(owner);
        book = new InvoiceBook(
            owner,
            IKycGate(address(kyc)),
            InvoiceBook.Rail.Native,
            address(remote),
            FUJI_C_ID,
            address(home),
            IERC20(address(0)),
            250_000
        );
        router = _router();
        vm.startPrank(owner);
        book.setPayRouter(address(router));
        book.setOperator(operator, true);
        kyc.setVerified(seller, true);
        kyc.setVerified(buyer, true);
        vm.stopPrank();

        IFiatTokenAdminIntegration admin = IFiatTokenAdminIntegration(address(USDC));
        vm.prank(admin.masterMinter());
        admin.configureMinter(address(this), 1_000_000_000);
        admin.mint(buyer, 100_000_000);
        admin.mint(address(this), 10_000_000);
    }

    function _setChain(bytes32 id) internal {
        vm.mockCall(WARP, abi.encodeWithSignature("getBlockchainID()"), abi.encode(id));
    }

    function _router() internal returns (PayRouter) {
        return new PayRouter(
            owner,
            USDC,
            IERC20TokenTransferrer(address(home)),
            L1_ID,
            address(remote),
            address(book),
            treasury,
            REQUIRED_GAS,
            RECIPIENT_GAS
        );
    }

    function _noFee() internal pure returns (TeleporterFeeInfo memory) {
        return TeleporterFeeInfo({feeTokenAddress: address(0), amount: 0});
    }

    function _usdc() internal pure returns (IERC20) {
        return IERC20(address(USDC));
    }

    /// registerWithHome -> delivered -> addCollateral (5 USDC) -> remote collateralized on home.
    function _registerAndCollateralize() internal {
        remote.registerWithHome(_noFee());
        assertTrue(messenger.deliver(messenger.messageCount() - 1), "register delivery");
        RemoteTokenTransferrerSettings memory st =
            home.getRemoteTokenTransferrerSettings(L1_ID, address(remote));
        assertTrue(st.registered);
        uint256 collateralNeeded = st.collateralNeeded;
        assertEq(collateralNeeded, RESERVE_IMBALANCE / SCALE, "home asks 5 USDC collateral");

        _usdc().approve(address(home), collateralNeeded);
        home.addCollateral(L1_ID, address(remote), collateralNeeded);
        st = home.getRemoteTokenTransferrerSettings(L1_ID, address(remote));
        assertEq(st.collateralNeeded, 0, "collateralized");
    }

    function _signedPay(PayRouter r, uint256 invoiceId, uint256 value, bytes32 salt)
        internal
        view
        returns (bytes32 nonce, uint256 validBefore, bytes memory sig)
    {
        nonce = r.payNonce(invoiceId, seller, value, salt);
        validBefore = block.timestamp + 1 hours;
        bytes32 structHash = keccak256(
            abi.encode(
                IFiatTokenAdminIntegration(address(USDC)).RECEIVE_WITH_AUTHORIZATION_TYPEHASH(),
                buyer,
                address(r),
                value,
                uint256(0),
                validBefore,
                nonce
            )
        );
        (uint8 v, bytes32 rr, bytes32 s) = vm.sign(
            buyerPk, keccak256(abi.encodePacked("\x19\x01", USDC.DOMAIN_SEPARATOR(), structHash))
        );
        sig = abi.encodePacked(rr, s, v);
    }

    function _pay(PayRouter r, uint256 invoiceId, uint256 value, bytes32 salt) internal {
        (bytes32 nonce, uint256 validBefore, bytes memory sig) =
            _signedPay(r, invoiceId, value, salt);
        vm.prank(platform);
        r.pay(invoiceId, seller, salt, buyer, value, 0, validBefore, nonce, sig);
    }

    /// Deliver the last message on the "L1"; the mint is pre-funded.
    function _deliverPayment(uint256 value) internal returns (bool) {
        vm.deal(address(remote), address(remote).balance + value * SCALE);
        return messenger.deliver(messenger.messageCount() - 1);
    }

    function _payAndDeliver(PayRouter r, uint256 invoiceId, uint256 value, bytes32 salt)
        internal
        returns (bool)
    {
        _pay(r, invoiceId, value, salt);
        return _deliverPayment(value);
    }

    function test_Integration_PayDeliversToInvoiceBook() public {
        _registerAndCollateralize();
        vm.prank(seller);
        uint256 id = book.createInvoice(12_000_000, "INV-1");

        _pay(router, id, 7_000_000, "s1");
        vm.deal(address(remote), address(remote).balance + 7_000_000 * SCALE);
        uint256 last = messenger.messageCount() - 1;
        vm.expectEmit(true, true, true, true, address(book));
        emit InvoiceBook.PaymentApplied(
            id, buyer, seller, 7_000_000, 7_000_000, InvoiceBook.Status.Partial
        );
        assertTrue(messenger.deliver(last));

        assertEq(address(book).balance, 7_000_000 * SCALE);
        assertEq(book.sellerBalanceUsdc6(seller), 7_000_000);
        assertEq(_usdc().balanceOf(address(home)), 5_000_000 + 7_000_000, "collateral + payment");
        assertTrue(remote.getIsCollateralized());

        vm.prank(seller);
        book.withdraw();
        assertEq(seller.balance, 7_000_000 * SCALE);
    }

    /// Overpayment refund goes through the real NativeTokenRemote.send validation and arrives as
    /// USDC at the buyer's C-Chain address.
    function test_Integration_RefundBridgesBackToBuyer() public {
        _registerAndCollateralize();
        vm.prank(seller);
        uint256 id = book.createInvoice(5_000_000, "INV-2");
        assertTrue(_payAndDeliver(router, id, 8_000_000, "s2"));
        assertEq(book.getRefund(0).amountUsdc6, 3_000_000);

        uint256 buyerUsdcBefore = _usdc().balanceOf(buyer);
        vm.prank(operator);
        book.refund(0);
        assertEq(address(book).balance, 5_000_000 * SCALE, "refund left the book");
        assertEq(
            remote.BURNED_FOR_TRANSFER_ADDRESS().balance, 3_000_000 * SCALE, "burned on the L1"
        );

        assertTrue(messenger.deliver(messenger.messageCount() - 1), "refund delivery on C-Chain");
        assertEq(_usdc().balanceOf(buyer), buyerUsdcBefore + 3_000_000, "buyer got USDC back");
    }

    /// If receiveTokens reverts (here: a second router the book does not accept), the real remote
    /// sends the funds to TREASURY_L1 and the message still counts as delivered.
    function test_Integration_ReceiveTokensRevert_FundsGoToTreasury() public {
        _registerAndCollateralize();
        vm.prank(seller);
        uint256 id = book.createInvoice(5_000_000, "INV-3");
        PayRouter rogue = _router();

        assertTrue(_payAndDeliver(rogue, id, 2_000_000, "s3"), "message executes");
        assertEq(treasury.balance, 2_000_000 * SCALE, "fallback recipient got the funds");
        assertEq(address(book).balance, 0);
        assertEq(uint8(book.getInvoice(id).status), uint8(InvoiceBook.Status.Open));
    }

    /// Before addCollateral the home refuses sendAndCall, so pay reverts and the buyer's
    /// authorization is not spent.
    function test_Integration_PayRevertsUntilCollateralized() public {
        remote.registerWithHome(_noFee());
        assertTrue(messenger.deliver(0));
        vm.prank(seller);
        uint256 id = book.createInvoice(5_000_000, "INV-4");
        (bytes32 nonce, uint256 validBefore, bytes memory sig) =
            _signedPay(router, id, 1_000_000, "s4");
        vm.prank(platform);
        vm.expectRevert("TokenHome: collateral needed for remote");
        router.pay(id, seller, "s4", buyer, 1_000_000, 0, validBefore, nonce, sig);
        assertFalse(USDC.authorizationState(buyer, nonce));
    }
}
