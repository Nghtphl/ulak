// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {
    ITeleporterMessenger,
    TeleporterMessageInput,
    TeleporterFeeInfo
} from "@teleporter/ITeleporterMessenger.sol";
import {ITeleporterReceiver} from "@teleporter/ITeleporterReceiver.sol";
import {IFiatTokenV2} from "./interfaces/IFiatTokenV2.sol";

/// @title UlakGateway
/// @notice One-way bridge, C-Chain side. The buyer signs one EIP-3009 `ReceiveWithAuthorization`
/// (to = this gateway); the platform submits it and pays the C-Chain gas. The gateway takes the
/// USDC, LOCKS it here and sends a Teleporter message to `UlakMinter` on the Ulak L1, which mints
/// the same amount as native USDC and pays the invoice.
/// @dev Why one-way: the L1's only validator is a Builder Console managed node that nobody outside
/// can reach for Warp signatures, so no L1 -> C-Chain message can be signed (README §13). C-Chain
/// -> L1 works: those messages are signed by the Primary Network. ICTT needs an L1 -> C-Chain
/// message (`registerWithHome`) before its first transfer, so it cannot be set up today.
///
/// No owner, rescue or sweep function moves locked USDC out. The only exit is
/// `receiveTeleporterMessage`: a Teleporter message from the Ulak L1, sent by `l1Releaser` (a
/// contract on the L1 that burns native USDC, e.g. for refunds or redeem). `l1Releaser` is set
/// once by the owner and is address(0) today, so the exit is closed: no L1 -> C-Chain message can
/// be signed yet. It is here so refunds and redeem work without a new gateway once that opens.
///
/// The EIP-3009 nonce binds the payment to the invoice and to every destination address, as in
/// PayRouter, with its own tag: `payNonce(invoiceId, seller, value, salt)` hashes
/// PAY_TAG, the invoice, the amount, the per-payment salt, the L1 blockchain ID, the minter, the
/// book and this gateway. Changing any of them changes the hash and `pay` reverts.
///
/// `ULAK_MINTER` and `INVOICE_BOOK` are immutable: they are part of every signed nonce, so they
/// must never change. The L1 contracts are deployed first, so their addresses are known when
/// this contract is deployed; no address is predicted.
contract UlakGateway is ITeleporterReceiver, Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @notice Domain tag of the payment nonce. The frontend must hash the same string.
    bytes32 public constant PAY_TAG = keccak256("Ulak.Pay.oneway.v1");
    /// @notice Smallest payment: 0.01 USDC, the same as PayRouter and InvoiceBook.
    uint256 public constant MIN_PAYMENT_USDC6 = 10_000;
    /// @notice Lower bound for `requiredGasLimit`: the most expensive
    /// `UlakMinter.receiveTeleporterMessage` path measured with `forge test --isolate`
    /// (OneWayGas.t.sol: first delivery with an overpayment, 167,611 + the mint precompile's
    /// 31,756 = 199,367) plus 30% = 259,178, rounded up. Below it a delivery can run out of gas;
    /// Teleporter then stores the message as failed and anyone can run it again with
    /// `retryMessageExecution`, so no money is lost, but the payment is late.
    uint256 public constant MIN_REQUIRED_GAS = 260_000;

    IFiatTokenV2 public immutable USDC;
    ITeleporterMessenger public immutable TELEPORTER;
    /// @notice Blockchain ID (bytes32) of the Ulak L1.
    bytes32 public immutable L1_BLOCKCHAIN_ID;
    /// @notice UlakMinter on the L1: the only destination of this gateway's messages.
    address public immutable ULAK_MINTER;
    /// @notice InvoiceBook on the L1. Not called from here; bound into the nonce.
    address public immutable INVOICE_BOOK;

    /// @notice Gas the L1 delivery gets for `UlakMinter.receiveTeleporterMessage`.
    uint256 public requiredGasLimit;

    /// @notice USDC locked for payments (sum of `pay` values).
    uint256 public totalPaidUsdc6;
    /// @notice USDC locked by the owner to back native coins that existed before the bridge
    /// (genesis allocation). No message is sent for it.
    uint256 public collateralUsdc6;
    /// @notice USDC released back to C-Chain by `l1Releaser` messages.
    uint256 public totalReleasedUsdc6;

    /// @notice The L1 contract allowed to release USDC here. Set once; address(0) = exit closed.
    address public l1Releaser;

    event PaymentSent(
        uint256 indexed invoiceId,
        address indexed buyer,
        address indexed seller,
        uint256 amountUsdc6,
        bytes32 nonce,
        bytes32 teleporterMessageID
    );
    event CollateralLocked(uint256 amountUsdc6);
    event GasLimitSet(uint256 requiredGasLimit);
    event L1ReleaserSet(address indexed l1Releaser);
    event Released(address indexed to, uint256 amountUsdc6);

    error InvalidConfig();
    error InvalidGasLimit();
    error BelowMinimumPayment();
    error InvoiceNonceMismatch();
    error ZeroAmount();
    error L1ReleaserAlreadySet();
    error ExitClosed();
    error NotTeleporter();
    error WrongSourceChain();
    error WrongOriginSender();
    error ExceedsLocked();

    constructor(
        address initialOwner,
        IFiatTokenV2 usdc_,
        ITeleporterMessenger teleporter_,
        bytes32 l1BlockchainId_,
        address ulakMinter_,
        address invoiceBook_,
        uint256 requiredGasLimit_
    ) Ownable(initialOwner) {
        if (
            address(usdc_) == address(0) || address(teleporter_) == address(0)
                || l1BlockchainId_ == bytes32(0) || ulakMinter_ == address(0)
                || invoiceBook_ == address(0)
        ) revert InvalidConfig();
        USDC = usdc_;
        TELEPORTER = teleporter_;
        L1_BLOCKCHAIN_ID = l1BlockchainId_;
        ULAK_MINTER = ulakMinter_;
        INVOICE_BOOK = invoiceBook_;
        _setGasLimit(requiredGasLimit_);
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
                ULAK_MINTER,
                INVOICE_BOOK,
                address(this)
            )
        );
    }

    /// @notice Redeem the buyer's authorization, lock the USDC here and send the payment to the
    /// L1. If the Teleporter call reverts, the whole call reverts and the authorization is not
    /// spent.
    /// @param from The buyer (signer).
    /// @param salt The per-payment salt that went into the signed nonce.
    /// @param value Amount in USDC base units (6 decimals); also part of the nonce.
    /// @param signature Packed (r, s, v) EIP-712 signature, or an ERC-1271 signature.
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
    ) external nonReentrant returns (bytes32 messageID) {
        if (value < MIN_PAYMENT_USDC6) revert BelowMinimumPayment();
        if (nonce != payNonce(invoiceId, seller, value, salt)) revert InvoiceNonceMismatch();

        totalPaidUsdc6 += value;
        // Reverts unless the signature is from `from`, names this gateway as `to`, is in its
        // validity window and the nonce is unused (then the whole call, this write included,
        // is undone).
        USDC.receiveWithAuthorization(
            from, address(this), value, validAfter, validBefore, nonce, signature
        );

        messageID = TELEPORTER.sendCrossChainMessage(
            TeleporterMessageInput({
                destinationBlockchainID: L1_BLOCKCHAIN_ID,
                destinationAddress: ULAK_MINTER,
                feeInfo: TeleporterFeeInfo({feeTokenAddress: address(0), amount: 0}),
                requiredGasLimit: requiredGasLimit,
                allowedRelayerAddresses: new address[](0),
                message: abi.encode(invoiceId, seller, from, value)
            })
        );

        emit PaymentSent(invoiceId, from, seller, value, nonce, messageID);
    }

    /// @notice Lock USDC from the owner to back native coins that are not backed yet (the
    /// genesis allocation). Pulls with `transferFrom`, so approve first. One-way, like payments.
    function lockCollateral(uint256 amountUsdc6) external onlyOwner nonReentrant {
        if (amountUsdc6 == 0) revert ZeroAmount();
        collateralUsdc6 += amountUsdc6;
        IERC20(address(USDC)).safeTransferFrom(msg.sender, address(this), amountUsdc6);
        emit CollateralLocked(amountUsdc6);
    }

    /// @notice Set the L1 contract allowed to release USDC. Once only; cannot be changed or unset.
    function setL1Releaser(address l1Releaser_) external onlyOwner {
        if (l1Releaser != address(0)) revert L1ReleaserAlreadySet();
        if (l1Releaser_ == address(0)) revert InvalidConfig();
        l1Releaser = l1Releaser_;
        emit L1ReleaserSet(l1Releaser_);
    }

    /// @notice The only exit for locked USDC: a Teleporter message from `l1Releaser` on the
    /// L1, carrying `abi.encode(address to, uint256 amountUsdc6)`. Always reverts while
    /// `l1Releaser` is unset. A revert leaves the message in Teleporter for
    /// `retryMessageExecution`.
    function receiveTeleporterMessage(
        bytes32 sourceBlockchainID,
        address originSenderAddress,
        bytes calldata message
    ) external nonReentrant {
        address releaser = l1Releaser;
        if (releaser == address(0)) revert ExitClosed();
        if (msg.sender != address(TELEPORTER)) revert NotTeleporter();
        if (sourceBlockchainID != L1_BLOCKCHAIN_ID) revert WrongSourceChain();
        if (originSenderAddress != releaser) revert WrongOriginSender();

        (address to, uint256 amountUsdc6) = abi.decode(message, (address, uint256));
        if (amountUsdc6 == 0) revert ZeroAmount();
        if (amountUsdc6 > _locked()) revert ExceedsLocked();
        totalReleasedUsdc6 += amountUsdc6;
        IERC20(address(USDC)).safeTransfer(to, amountUsdc6);
        emit Released(to, amountUsdc6);
    }

    /// @notice The gas limit is not part of the nonce, so changing it does not invalidate
    /// signatures already given.
    function setRequiredGasLimit(uint256 requiredGasLimit_) external onlyOwner {
        _setGasLimit(requiredGasLimit_);
    }

    /// @notice USDC locked by this gateway: payments plus collateral minus releases.
    function totalLockedUsdc6() external view returns (uint256) {
        return _locked();
    }

    function _locked() private view returns (uint256) {
        return totalPaidUsdc6 + collateralUsdc6 - totalReleasedUsdc6;
    }

    function _setGasLimit(uint256 gasLimit) private {
        if (gasLimit < MIN_REQUIRED_GAS) revert InvalidGasLimit();
        requiredGasLimit = gasLimit;
        emit GasLimitSet(gasLimit);
    }
}
