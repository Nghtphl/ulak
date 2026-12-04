// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

// Cross-language test vectors for the one-way bridge (UlakGateway). Same fixed inputs as
// PayVectors.fork.t.sol, with the gateway's PAY_TAG and destinations. Computes in Solidity:
//   1. UlakGateway.payNonce(invoiceId, seller, amount, salt)
//   2. the EIP-712 ReceiveWithAuthorization digest (to = gateway) over the real Fuji USDC domain
//   3. a signature from the fixed TEST key, accepted by the real token
// and writes test/vectors/oneway-vectors.json (a separate file, so the PayRouter vectors in
// pay-vectors.json stay exactly as they are). The frontend must reproduce every value.
// The test key is keccak256("ulak.vectors.test-buyer"): public, holds nothing.
//
// MOCKED: none here (no message is sent).
// Run: forge test --match-contract OneWayVectorsForkTest

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ITeleporterMessenger} from "@teleporter/ITeleporterMessenger.sol";
import {UlakGateway} from "../src/UlakGateway.sol";
import {IFiatTokenV2} from "../src/interfaces/IFiatTokenV2.sol";

contract OneWayVectorsForkTest is Test {
    IFiatTokenV2 internal constant USDC = IFiatTokenV2(0x5425890298aed601595a70AB815c96711a31Bc65);
    address internal constant TELEPORTER = 0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf;
    uint256 internal constant FORK_BLOCK = 62_048_439;
    string internal constant OUT = "./test/vectors/oneway-vectors.json";

    bytes32 internal constant L1_ID =
        0x15bae24fa3f828b4b5ebe4f98692bd0d5117b2f5a8c55e198a27f44fb24523c3;
    address internal constant BOOK = 0x3333333333333333333333333333333333333333;
    address internal constant SELLER = 0x6666666666666666666666666666666666666666;
    address internal constant MINTER = 0x7777777777777777777777777777777777777777;
    address internal constant GATEWAY = 0x8888888888888888888888888888888888888888;
    uint256 internal constant INVOICE_ID = 42;
    uint256 internal constant AMOUNT = 12_500_000;
    bytes32 internal constant SALT =
        0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef;
    uint256 internal constant VALID_AFTER = 0;
    uint256 internal constant VALID_BEFORE = 1_800_000_000;
    string internal constant TEST_BUYER_KEY_SEED = "ulak.vectors.test-buyer";

    function test_WriteOneWayVectors() public {
        vm.createSelectFork(
            vm.envOr("FUJI_RPC_URL", string("https://api.avax-test.network/ext/bc/C/rpc")),
            FORK_BLOCK
        );
        uint256 pk = uint256(keccak256(bytes(TEST_BUYER_KEY_SEED)));
        address buyer = vm.addr(pk);

        UlakGateway impl = new UlakGateway(
            address(this), USDC, ITeleporterMessenger(TELEPORTER), L1_ID, MINTER, BOOK, 300_000
        );
        vm.etch(GATEWAY, address(impl).code);
        bytes32 nonce = UlakGateway(GATEWAY).payNonce(INVOICE_ID, SELLER, AMOUNT, SALT);
        assertEq(
            nonce,
            keccak256(
                abi.encode(
                    keccak256("Ulak.Pay.oneway.v1"),
                    INVOICE_ID,
                    SELLER,
                    AMOUNT,
                    SALT,
                    L1_ID,
                    MINTER,
                    BOOK,
                    GATEWAY
                )
            )
        );

        bytes32 domainSeparator = USDC.DOMAIN_SEPARATOR();
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256(
                    "ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
                ),
                buyer,
                GATEWAY,
                AMOUNT,
                VALID_AFTER,
                VALID_BEFORE,
                nonce
            )
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        bytes memory signature = abi.encodePacked(r, s, v);

        // The real token accepts it when the gateway redeems it. (0x8888… already holds USDC on
        // Fuji, so check the change, not the balance.)
        deal(address(USDC), buyer, AMOUNT);
        uint256 before = IERC20(address(USDC)).balanceOf(GATEWAY);
        vm.warp(VALID_BEFORE - 1);
        vm.prank(GATEWAY);
        USDC.receiveWithAuthorization(
            buyer, GATEWAY, AMOUNT, VALID_AFTER, VALID_BEFORE, nonce, signature
        );
        assertEq(IERC20(address(USDC)).balanceOf(GATEWAY) - before, AMOUNT);

        string memory inputs = "inputs";
        vm.serializeString(inputs, "payTag", "Ulak.Pay.oneway.v1");
        vm.serializeUint(inputs, "invoiceId", INVOICE_ID);
        vm.serializeAddress(inputs, "seller", SELLER);
        vm.serializeUint(inputs, "amountUsdc6", AMOUNT);
        vm.serializeBytes32(inputs, "salt", SALT);
        vm.serializeBytes32(inputs, "l1BlockchainId", L1_ID);
        vm.serializeAddress(inputs, "ulakMinter", MINTER);
        vm.serializeAddress(inputs, "invoiceBook", BOOK);
        vm.serializeAddress(inputs, "gateway", GATEWAY);
        vm.serializeAddress(inputs, "buyer", buyer);
        vm.serializeUint(inputs, "validAfter", VALID_AFTER);
        inputs = vm.serializeUint(inputs, "validBefore", VALID_BEFORE);
        string memory root = "root";
        vm.serializeString(
            root,
            "note",
            "Generated by contracts/test/OneWayVectors.fork.t.sol. The signature is from a public TEST key: keccak256(utf8 testBuyerKeySeed). Never fund it."
        );
        vm.serializeString(
            root,
            "nonceEncoding",
            "keccak256(abi.encode(keccak256(payTag), invoiceId, seller, amountUsdc6, salt, l1BlockchainId, ulakMinter, invoiceBook, gateway))"
        );
        vm.serializeString(root, "testBuyerKeySeed", TEST_BUYER_KEY_SEED);
        vm.serializeString(root, "inputs", inputs);
        vm.serializeBytes32(root, "nonce", nonce);
        vm.serializeBytes32(root, "domainSeparator", domainSeparator);
        vm.serializeBytes32(root, "structHash", structHash);
        vm.serializeBytes32(root, "digest", digest);
        string memory json = vm.serializeBytes(root, "signature", signature);
        vm.writeJson(json, OUT);
    }
}
