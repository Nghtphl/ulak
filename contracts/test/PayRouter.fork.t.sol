// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

// Fuji fork test for PayRouter against the REAL Circle USDC on Fuji
// (0x5425890298aed601595a70AB815c96711a31Bc65, FiatToken v2.2 / EIP-3009).
//
// MOCK: the ICTT ERC20TokenHome is mocked (test/mocks/MockERC20TokenHome.sol) because the
// real Home is not deployed yet (Paket 3). The mock applies TokenHome's sendAndCall input
// checks, pulls the USDC from the router like ERC20TokenHome and emits the same
// TokensAndCallSent event, but sends no Teleporter message. The L1 blockchain ID,
// NativeTokenRemote and InvoiceBook addresses below are placeholders for the same reason; they
// only feed the nonce hash and the sendAndCall input here.
//
// Run: forge test --match-path test/PayRouter.fork.t.sol (needs FUJI_RPC_URL or the public RPC).

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20TokenTransferrer} from "@ictt/interfaces/IERC20TokenTransferrer.sol";
import {SendAndCallInput} from "@ictt/interfaces/ITokenTransferrer.sol";
import {PayRouter} from "../src/PayRouter.sol";
import {IFiatTokenV2} from "../src/interfaces/IFiatTokenV2.sol";
import {MockERC20TokenHome} from "./mocks/MockERC20TokenHome.sol";

interface IFiatTokenAdmin {
    function masterMinter() external view returns (address);
    function configureMinter(address minter, uint256 minterAllowedAmount) external returns (bool);
    function mint(address to, uint256 amount) external returns (bool);
    function RECEIVE_WITH_AUTHORIZATION_TYPEHASH() external view returns (bytes32);
}

contract PayRouterForkTest is Test {
    IFiatTokenV2 internal constant USDC = IFiatTokenV2(0x5425890298aed601595a70AB815c96711a31Bc65);
    /// @dev Pinned so the test is reproducible; Fuji's public RPC serves historical state.
    uint256 internal constant FORK_BLOCK = 62_048_439;

    // Placeholders until the L1 and ICTT exist (see header).
    bytes32 internal constant L1_ID = keccak256("ulak-l1-placeholder");
    address internal constant REMOTE = address(0xA11CE);
    address internal constant BOOK = address(0xB00C);
    address internal constant TREASURY_L1 = address(0x7EA5);

    uint256 internal constant REQUIRED_GAS = 400_000;
    uint256 internal constant RECIPIENT_GAS = 200_000;

    MockERC20TokenHome internal home;
    PayRouter internal router;

    uint256 internal buyerPk = uint256(keccak256("ulak.fork-test.buyer"));
    address internal buyer;
    address internal seller = makeAddr("seller");
    address internal relayer = makeAddr("relayer");
    address internal attacker = makeAddr("attacker");

    uint256 internal constant INVOICE = 1;
    uint256 internal constant AMOUNT = 7_000_000; // 7 USDC
    bytes32 internal constant SALT = keccak256("payment-1");

    function setUp() public {
        string memory rpc =
            vm.envOr("FUJI_RPC_URL", string("https://api.avax-test.network/ext/bc/C/rpc"));
        vm.createSelectFork(rpc, FORK_BLOCK);
        buyer = vm.addr(buyerPk);

        home = new MockERC20TokenHome(IERC20(address(USDC)));
        router = new PayRouter(
            address(this),
            USDC,
            IERC20TokenTransferrer(address(home)),
            L1_ID,
            REMOTE,
            BOOK,
            TREASURY_L1,
            REQUIRED_GAS,
            RECIPIENT_GAS
        );

        _fundBuyer(100_000_000);
    }

    /// @dev Real USDC mint path: the master minter configures this test as a minter.
    function _fundBuyer(uint256 amount) internal {
        IFiatTokenAdmin admin = IFiatTokenAdmin(address(USDC));
        vm.prank(admin.masterMinter());
        admin.configureMinter(address(this), amount);
        admin.mint(buyer, amount);
        assertEq(IERC20(address(USDC)).balanceOf(buyer), amount);
    }

    function _sign(uint256 pk, address to, uint256 value, uint256 validBefore, bytes32 nonce)
        internal
        view
        returns (bytes memory)
    {
        bytes32 structHash = keccak256(
            abi.encode(
                IFiatTokenAdmin(address(USDC)).RECEIVE_WITH_AUTHORIZATION_TYPEHASH(),
                vm.addr(pk),
                to,
                value,
                uint256(0),
                validBefore,
                nonce
            )
        );
        bytes32 digest =
            keccak256(abi.encodePacked("\x19\x01", USDC.DOMAIN_SEPARATOR(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return abi.encodePacked(r, s, v);
    }

    function _signedPay()
        internal
        view
        returns (bytes32 nonce, uint256 validBefore, bytes memory sig)
    {
        nonce = router.payNonce(INVOICE, seller, AMOUNT, SALT);
        validBefore = block.timestamp + 1 hours;
        sig = _sign(buyerPk, address(router), AMOUNT, validBefore, nonce);
    }

    // §1.2 case 1: only the payee (the router) can redeem the authorization.
    function test_Fork_RevertWhen_SomeoneElseRedeemsSignature() public {
        (bytes32 nonce, uint256 validBefore, bytes memory sig) = _signedPay();
        vm.prank(attacker);
        vm.expectRevert("FiatTokenV2: caller must be the payee");
        USDC.receiveWithAuthorization(buyer, address(router), AMOUNT, 0, validBefore, nonce, sig);
    }

    // §1.2 case 2: the same signature cannot be pointed at another invoice or seller.
    function test_Fork_RevertWhen_InvoiceOrSellerSwapped() public {
        (bytes32 nonce, uint256 validBefore, bytes memory sig) = _signedPay();

        vm.prank(relayer);
        vm.expectRevert(PayRouter.InvoiceNonceMismatch.selector);
        router.pay(INVOICE + 1, seller, SALT, buyer, AMOUNT, 0, validBefore, nonce, sig);

        vm.prank(relayer);
        vm.expectRevert(PayRouter.InvoiceNonceMismatch.selector);
        router.pay(INVOICE, attacker, SALT, buyer, AMOUNT, 0, validBefore, nonce, sig);

        assertFalse(USDC.authorizationState(buyer, nonce), "authorization still unused");
    }

    // §1.2 case 3: the same signature cannot be used twice.
    function test_Fork_RevertWhen_SignatureReplayed() public {
        (bytes32 nonce, uint256 validBefore, bytes memory sig) = _signedPay();
        vm.prank(relayer);
        router.pay(INVOICE, seller, SALT, buyer, AMOUNT, 0, validBefore, nonce, sig);

        vm.prank(relayer);
        vm.expectRevert("FiatTokenV2: authorization is used or canceled");
        router.pay(INVOICE, seller, SALT, buyer, AMOUNT, 0, validBefore, nonce, sig);
    }

    // §1.2 case 4: a correct call emits TokensAndCallSent and leaves no USDC in the router.
    function test_Fork_PaySendsAndCallsWithInvoicePayload() public {
        (bytes32 nonce, uint256 validBefore, bytes memory sig) = _signedPay();
        IERC20 usdc = IERC20(address(USDC));
        uint256 buyerBefore = usdc.balanceOf(buyer);
        uint256 buyerAvaxBefore = buyer.balance;

        SendAndCallInput memory expected = SendAndCallInput({
            destinationBlockchainID: L1_ID,
            destinationTokenTransferrerAddress: REMOTE,
            recipientContract: BOOK,
            recipientPayload: abi.encode(INVOICE, seller, buyer),
            requiredGasLimit: REQUIRED_GAS,
            recipientGasLimit: RECIPIENT_GAS,
            multiHopFallback: address(0),
            fallbackRecipient: TREASURY_L1,
            primaryFeeTokenAddress: address(0),
            primaryFee: 0,
            secondaryFee: 0
        });
        vm.expectEmit(true, true, false, true, address(home));
        emit MockERC20TokenHome.TokensAndCallSent(
            keccak256(abi.encode(address(home), uint256(1))), address(router), expected, AMOUNT
        );
        vm.expectEmit(address(router));
        emit PayRouter.PaymentSent(INVOICE, buyer, seller, AMOUNT, nonce);

        vm.prank(relayer); // the relayer pays gas; the buyer holds no AVAX
        router.pay(INVOICE, seller, SALT, buyer, AMOUNT, 0, validBefore, nonce, sig);

        assertEq(usdc.balanceOf(address(router)), 0, "router keeps no USDC");
        assertEq(usdc.allowance(address(router), address(home)), 0, "no leftover allowance");
        assertEq(usdc.balanceOf(address(home)), AMOUNT);
        assertEq(usdc.balanceOf(buyer), buyerBefore - AMOUNT);
        assertEq(buyer.balance, buyerAvaxBefore, "buyer spent no AVAX");
        assertTrue(USDC.authorizationState(buyer, nonce));
    }

    /// @dev M-2: with a per-payment salt, the same buyer can pay the same amount on the same
    /// invoice twice (installments). Without the salt both payments would share one nonce.
    function test_Fork_SameBuyerSameInvoiceSameAmountTwice() public {
        uint256 validBefore = block.timestamp + 1 hours;
        bytes32 salt2 = keccak256("payment-2");
        bytes32 n1 = router.payNonce(INVOICE, seller, AMOUNT, SALT);
        bytes32 n2 = router.payNonce(INVOICE, seller, AMOUNT, salt2);
        assertTrue(n1 != n2);
        bytes memory sig1 = _sign(buyerPk, address(router), AMOUNT, validBefore, n1);
        bytes memory sig2 = _sign(buyerPk, address(router), AMOUNT, validBefore, n2);

        vm.startPrank(relayer);
        router.pay(INVOICE, seller, SALT, buyer, AMOUNT, 0, validBefore, n1, sig1);
        router.pay(INVOICE, seller, salt2, buyer, AMOUNT, 0, validBefore, n2, sig2);
        vm.stopPrank();

        assertEq(IERC20(address(USDC)).balanceOf(address(home)), 2 * AMOUNT);
        assertEq(home.messageCount(), 2);
    }

    function test_Fork_RevertWhen_SaltSwapped() public {
        (bytes32 nonce, uint256 validBefore, bytes memory sig) = _signedPay();
        vm.prank(relayer);
        vm.expectRevert(PayRouter.InvoiceNonceMismatch.selector);
        router.pay(
            INVOICE, seller, keccak256("other-salt"), buyer, AMOUNT, 0, validBefore, nonce, sig
        );
    }

    function test_Fork_RevertWhen_AmountChanged() public {
        (bytes32 nonce, uint256 validBefore, bytes memory sig) = _signedPay();
        vm.prank(relayer);
        vm.expectRevert(PayRouter.InvoiceNonceMismatch.selector);
        router.pay(INVOICE, seller, SALT, buyer, AMOUNT + 1, 0, validBefore, nonce, sig);
    }

    function test_Fork_RevertWhen_Expired() public {
        (bytes32 nonce, uint256 validBefore, bytes memory sig) = _signedPay();
        vm.warp(validBefore + 1);
        vm.prank(relayer);
        vm.expectRevert("FiatTokenV2: authorization is expired");
        router.pay(INVOICE, seller, SALT, buyer, AMOUNT, 0, validBefore, nonce, sig);
    }

    function test_Fork_RevertWhen_SignedByAnotherKey() public {
        bytes32 nonce = router.payNonce(INVOICE, seller, AMOUNT, SALT);
        uint256 validBefore = block.timestamp + 1 hours;
        bytes memory sig = _sign(
            uint256(keccak256("ulak.fork-test.wrong-key")),
            address(router),
            AMOUNT,
            validBefore,
            nonce
        );
        vm.prank(relayer);
        vm.expectRevert("FiatTokenV2: invalid signature");
        router.pay(INVOICE, seller, SALT, buyer, AMOUNT, 0, validBefore, nonce, sig);
    }
}
