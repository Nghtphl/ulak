// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC20TokenTransferrer} from "@ictt/interfaces/IERC20TokenTransferrer.sol";
import {SendAndCallInput} from "@ictt/interfaces/ITokenTransferrer.sol";
import {IFiatTokenV2} from "./interfaces/IFiatTokenV2.sol";

/// @title PayRouter
/// @notice C-Chain entry point for invoice payments. The buyer signs one EIP-3009
/// `ReceiveWithAuthorization` (to = this router); anyone (the Ulak relayer) submits it and pays
/// the C-Chain gas. The router pulls the USDC and bridges it with ICTT `sendAndCall` to
/// `InvoiceBook` on the Ulak L1, where it arrives as native USDC.
/// @dev The EIP-3009 nonce is not random: it is `payNonce(invoiceId, seller, value, salt)`, a
/// hash of the invoice and of every destination address. `salt` is chosen by the frontend for
/// each payment so the same buyer can pay the same amount on the same invoice more than once
/// (installments); without it the second authorization would reuse a spent nonce. A signature therefore pays exactly one
/// invoice of one seller through this router to this L1/remote/book; changing any of them
/// changes the hash and `pay` reverts. Front-running `pay` with the same arguments only makes
/// the payment the buyer asked for. `seller` cannot be checked here (invoices live on the L1),
/// so it travels in the payload and `InvoiceBook` compares it with the invoice's seller.
contract PayRouter is Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @notice Domain tag of the payment nonce. The frontend must hash the same string.
    bytes32 public constant PAY_TAG = keccak256("Ulak.Pay.v1");
    /// @notice Smallest payment the router accepts: 0.01 USDC (L-3). Keeps dust payments,
    /// which cost the relayer gas on both chains, out of the flow.
    uint256 public constant MIN_PAYMENT_USDC6 = 10_000;
    /// @notice Lower bound for `recipientGasLimit` (L-1, N-1): the most expensive
    /// `InvoiceBook.receiveTokens` path measured with `forge test --isolate` (123,932) times 64/63,
    /// because the remote's exact-gas call needs gasleft() >= recipientGasLimit * 64/63
    /// (= 125,900), rounded up with headroom. Below it a payment can run out of gas and land in the
    /// treasury fallback.
    uint256 public constant MIN_RECIPIENT_GAS = 130_000;
    /// @notice NativeTokenRemote's own gas around the recipient call on the first delivery,
    /// mint precompile included (106,162 measured in RemoteDeliveryGas.t.sol), rounded up.
    uint256 public constant MIN_REMOTE_OVERHEAD_GAS = 107_000;

    IFiatTokenV2 public immutable USDC;
    IERC20TokenTransferrer public immutable TOKEN_HOME;
    /// @notice Blockchain ID (bytes32) of the Ulak L1.
    bytes32 public immutable L1_BLOCKCHAIN_ID;
    address public immutable NATIVE_TOKEN_REMOTE;
    address public immutable INVOICE_BOOK;
    /// @notice L1 address that receives the funds if `receiveTokens` reverts unexpectedly
    /// (e.g. out of gas). Must accept native transfers.
    address public immutable TREASURY_L1;

    /// @notice Gas for the whole ICM delivery on the L1 (mint + receiveTokens).
    uint256 public requiredGasLimit;
    /// @notice Gas forwarded to `InvoiceBook.receiveTokens`.
    uint256 public recipientGasLimit;

    event PaymentSent(
        uint256 indexed invoiceId,
        address indexed buyer,
        address indexed seller,
        uint256 amountUsdc6,
        bytes32 nonce
    );
    event GasLimitsSet(uint256 requiredGasLimit, uint256 recipientGasLimit);

    error InvalidConfig();
    error InvalidGasLimits();
    error BelowMinimumPayment();
    error InvoiceNonceMismatch();

    constructor(
        address initialOwner,
        IFiatTokenV2 usdc_,
        IERC20TokenTransferrer tokenHome_,
        bytes32 l1BlockchainId_,
        address nativeTokenRemote_,
        address invoiceBook_,
        address treasuryL1_,
        uint256 requiredGasLimit_,
        uint256 recipientGasLimit_
    ) Ownable(initialOwner) {
        if (
            address(usdc_) == address(0) || address(tokenHome_) == address(0)
                || l1BlockchainId_ == bytes32(0) || nativeTokenRemote_ == address(0)
                || invoiceBook_ == address(0) || treasuryL1_ == address(0)
        ) revert InvalidConfig();
        USDC = usdc_;
        TOKEN_HOME = tokenHome_;
        L1_BLOCKCHAIN_ID = l1BlockchainId_;
        NATIVE_TOKEN_REMOTE = nativeTokenRemote_;
        INVOICE_BOOK = invoiceBook_;
        TREASURY_L1 = treasuryL1_;
        _setGasLimits(requiredGasLimit_, recipientGasLimit_);
    }

    /// @notice The EIP-3009 nonce a buyer must sign to pay `amountUsdc6` on `invoiceId`.
    /// @param salt Any value unique per payment (the frontend uses random bytes).
    function payNonce(uint256 invoiceId, address seller, uint256 amountUsdc6, bytes32 salt)
        public
        view
        returns (bytes32)
    {
        return keccak256(
            abi.encode(
                PAY_TAG,
                invoiceId,
                seller,
                amountUsdc6,
                salt,
                L1_BLOCKCHAIN_ID,
                NATIVE_TOKEN_REMOTE,
                INVOICE_BOOK,
                address(this)
            )
        );
    }

    /// @notice Redeem the buyer's authorization and bridge the USDC to the invoice on the L1.
    /// @param from The buyer (signer). The L1 side refunds to this address on C-Chain.
    /// @param salt The per-payment salt that went into the signed nonce.
    /// @param value Amount in USDC base units (6 decimals); also part of the nonce.
    /// @param signature Packed (r, s, v) EIP-712 signature over ReceiveWithAuthorization.
    function pay(
        uint256 invoiceId,
        address seller,
        bytes32 salt,
        address from,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        bytes calldata signature
    ) external nonReentrant {
        if (value < MIN_PAYMENT_USDC6) revert BelowMinimumPayment();
        if (nonce != payNonce(invoiceId, seller, value, salt)) revert InvoiceNonceMismatch();

        // Reverts unless the signature is from `from`, names this router as `to`, is in its
        // validity window and the nonce is unused. The buyer comes from the signature, not
        // from a free parameter.
        USDC.receiveWithAuthorization(
            from, address(this), value, validAfter, validBefore, nonce, signature
        );

        IERC20(address(USDC)).forceApprove(address(TOKEN_HOME), value);
        TOKEN_HOME.sendAndCall(
            SendAndCallInput({
                destinationBlockchainID: L1_BLOCKCHAIN_ID,
                destinationTokenTransferrerAddress: NATIVE_TOKEN_REMOTE,
                recipientContract: INVOICE_BOOK,
                recipientPayload: abi.encode(invoiceId, seller, from),
                requiredGasLimit: requiredGasLimit,
                recipientGasLimit: recipientGasLimit,
                multiHopFallback: address(0),
                fallbackRecipient: TREASURY_L1,
                primaryFeeTokenAddress: address(0),
                primaryFee: 0,
                secondaryFee: 0
            }),
            value
        );

        emit PaymentSent(invoiceId, from, seller, value, nonce);
    }

    /// @notice Gas limits are not part of the nonce, so changing them does not invalidate
    /// signatures already given.
    function setGasLimits(uint256 requiredGasLimit_, uint256 recipientGasLimit_)
        external
        onlyOwner
    {
        _setGasLimits(requiredGasLimit_, recipientGasLimit_);
    }

    function _setGasLimits(uint256 required, uint256 recipient) private {
        // TokenHome requires 0 < recipient < required. On top of that, the recipient limit must
        // cover the worst receiveTokens path, and the required limit must leave the remote its
        // overhead while still forwarding the full recipient limit (63/64 rule).
        if (recipient < MIN_RECIPIENT_GAS) revert InvalidGasLimits();
        if (required < (recipient * 64) / 63 + MIN_REMOTE_OVERHEAD_GAS) revert InvalidGasLimits();
        requiredGasLimit = required;
        recipientGasLimit = recipient;
        emit GasLimitsSet(required, recipient);
    }
}
