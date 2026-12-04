// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

// Cross-language test vectors for the frontend. With fixed inputs this computes, in Solidity:
//   1. PayRouter.payNonce(invoiceId, seller, amount, salt)
//   2. the DOMAIN_SEPARATOR of the real Fuji USDC (read from a fork, and rebuilt from its domain
//      fields to prove the frontend's domain is right)
//   3. the full EIP-712 ReceiveWithAuthorization digest and a signature from a fixed TEST key
// and writes them to test/vectors/pay-vectors.json. The frontend (viem/ethers) must produce the
// same values from the same inputs. The test key is keccak256("ulak.vectors.test-buyer"):
// public, holds nothing.
//
// Run: forge test --match-contract PayVectorsForkTest

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20TokenTransferrer} from "@ictt/interfaces/IERC20TokenTransferrer.sol";
import {PayRouter} from "../src/PayRouter.sol";
import {IFiatTokenV2} from "../src/interfaces/IFiatTokenV2.sol";

contract PayVectorsForkTest is Test {
    IFiatTokenV2 internal constant USDC = IFiatTokenV2(0x5425890298aed601595a70AB815c96711a31Bc65);
    uint256 internal constant FORK_BLOCK = 62_048_439;
    string internal constant OUT = "./test/vectors/pay-vectors.json";

    // Fixed inputs. Contract addresses are placeholders until the real deploy; the frontend
    // test feeds the same values.
    bytes32 internal constant L1_ID =
        0x15bae24fa3f828b4b5ebe4f98692bd0d5117b2f5a8c55e198a27f44fb24523c3;
    address internal constant TOKEN_HOME = 0x1111111111111111111111111111111111111111;
    address internal constant REMOTE = 0x2222222222222222222222222222222222222222;
    address internal constant BOOK = 0x3333333333333333333333333333333333333333;
    address internal constant TREASURY = 0x4444444444444444444444444444444444444444;
    address internal constant ROUTER = 0x5555555555555555555555555555555555555555;
    address internal constant SELLER = 0x6666666666666666666666666666666666666666;
    uint256 internal constant INVOICE_ID = 42;
    uint256 internal constant AMOUNT = 12_500_000; // 12.5 USDC
    bytes32 internal constant SALT =
        0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef;
    uint256 internal constant VALID_AFTER = 0;
    uint256 internal constant VALID_BEFORE = 1_800_000_000;
    /// Public TEST key, derived so no key literal sits in the repo. Never fund it.
    string internal constant TEST_BUYER_KEY_SEED = "ulak.vectors.test-buyer";

    bytes32 internal nonce;
    bytes32 internal domainSeparator;
    bytes32 internal structHash;
    bytes32 internal digest;
    bytes internal signature;
    address internal buyer;

    function test_WritePayVectors() public {
        vm.createSelectFork(
            vm.envOr("FUJI_RPC_URL", string("https://api.avax-test.network/ext/bc/C/rpc")),
            FORK_BLOCK
        );
        uint256 testBuyerPk = uint256(keccak256(bytes(TEST_BUYER_KEY_SEED)));
        buyer = vm.addr(testBuyerPk);
        _nonce();
        _domain();
        _digestAndSign(testBuyerPk);
        _acceptedByToken();
        _write();
    }

    /// 1. nonce: the contract (at a fixed address) and an independent re-computation agree.
    function _nonce() internal {
        PayRouter impl = new PayRouter(
            address(this),
            USDC,
            IERC20TokenTransferrer(TOKEN_HOME),
            L1_ID,
            REMOTE,
            BOOK,
            TREASURY,
            310_000,
            162_000
        );
        vm.etch(ROUTER, address(impl).code);
        nonce = PayRouter(ROUTER).payNonce(INVOICE_ID, SELLER, AMOUNT, SALT);
        bytes32 expected = keccak256(
            abi.encode(
                keccak256("Ulak.Pay.v1"),
                INVOICE_ID,
                SELLER,
                AMOUNT,
                SALT,
                L1_ID,
                REMOTE,
                BOOK,
                ROUTER
            )
        );
        assertEq(nonce, expected);
    }

    /// 2. domain: rebuilt from its fields equals the token's own value.
    function _domain() internal {
        domainSeparator = USDC.DOMAIN_SEPARATOR();
        bytes32 rebuilt = keccak256(
            abi.encode(
                keccak256(
                    "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"
                ),
                keccak256("USD Coin"),
                keccak256("2"),
                uint256(43_113),
                address(USDC)
            )
        );
        assertEq(domainSeparator, rebuilt, "USDC domain is USD Coin / 2 / 43113");
    }

    /// 3. typed data digest and a signature from the fixed test key.
    function _digestAndSign(uint256 pk) internal {
        bytes32 typehash = keccak256(
            "ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
        );
        structHash = keccak256(
            abi.encode(typehash, buyer, ROUTER, AMOUNT, VALID_AFTER, VALID_BEFORE, nonce)
        );
        digest = keccak256(abi.encodePacked("\x19\x01", domainSeparator, structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        signature = abi.encodePacked(r, s, v);
    }

    /// The real token accepts the signature when the router redeems it.
    function _acceptedByToken() internal {
        deal(address(USDC), buyer, AMOUNT);
        vm.warp(VALID_BEFORE - 1);
        vm.prank(ROUTER);
        USDC.receiveWithAuthorization(
            buyer, ROUTER, AMOUNT, VALID_AFTER, VALID_BEFORE, nonce, signature
        );
        assertEq(IERC20(address(USDC)).balanceOf(ROUTER), AMOUNT);
    }

    function _write() internal {
        string memory inputs = "inputs";
        vm.serializeString(inputs, "payTag", "Ulak.Pay.v1");
        vm.serializeUint(inputs, "invoiceId", INVOICE_ID);
        vm.serializeAddress(inputs, "seller", SELLER);
        vm.serializeUint(inputs, "amountUsdc6", AMOUNT);
        vm.serializeBytes32(inputs, "salt", SALT);
        vm.serializeBytes32(inputs, "l1BlockchainId", L1_ID);
        vm.serializeAddress(inputs, "nativeTokenRemote", REMOTE);
        vm.serializeAddress(inputs, "invoiceBook", BOOK);
        vm.serializeAddress(inputs, "payRouter", ROUTER);
        vm.serializeAddress(inputs, "buyer", buyer);
        vm.serializeUint(inputs, "validAfter", VALID_AFTER);
        inputs = vm.serializeUint(inputs, "validBefore", VALID_BEFORE);

        string memory domain = "domain";
        vm.serializeString(domain, "name", "USD Coin");
        vm.serializeString(domain, "version", "2");
        vm.serializeUint(domain, "chainId", 43_113);
        domain = vm.serializeAddress(domain, "verifyingContract", address(USDC));

        string memory root = "root";
        vm.serializeString(
            root,
            "note",
            "Generated by contracts/test/PayVectors.fork.t.sol. The signature is from a public TEST key: keccak256(utf8 testBuyerKeySeed). Never fund it."
        );
        vm.serializeString(
            root,
            "nonceEncoding",
            "keccak256(abi.encode(keccak256(payTag), invoiceId, seller, amountUsdc6, salt, l1BlockchainId, nativeTokenRemote, invoiceBook, payRouter))"
        );
        vm.serializeString(
            root,
            "primaryType",
            "ReceiveWithAuthorization(address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce)"
        );
        vm.serializeString(root, "testBuyerKeySeed", TEST_BUYER_KEY_SEED);
        vm.serializeString(root, "inputs", inputs);
        vm.serializeString(root, "domain", domain);
        vm.serializeBytes32(root, "nonce", nonce);
        vm.serializeBytes32(root, "domainSeparator", domainSeparator);
        vm.serializeBytes32(root, "structHash", structHash);
        vm.serializeBytes32(root, "digest", digest);
        string memory json = vm.serializeBytes(root, "signature", signature);
        vm.writeJson(json, OUT);
    }
}
