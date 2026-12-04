// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Address} from "@openzeppelin/contracts/utils/Address.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {INativeSendAndCallReceiver} from "@ictt/interfaces/INativeSendAndCallReceiver.sol";
import {INativeTokenTransferrer} from "@ictt/interfaces/INativeTokenTransferrer.sol";
import {SendTokensInput} from "@ictt/interfaces/ITokenTransferrer.sol";
import {IKycGate} from "./interfaces/IKycGate.sol";

/// @title InvoiceBook
/// @notice B2B invoices settled in USDC. Sellers issue invoices; buyers pay them through
/// `PayRouter` on C-Chain with one gasless signature.
/// @dev The payment core (`_applyPayment`) does not know how the money arrived. Three rails
/// feed it, fixed per deployment:
/// - `Rail.Native` (Ulak L1): USDC arrives as the L1's native gas token through ICTT
///   `sendAndCall`, and `NativeTokenRemote` calls `receiveTokens`. For when L1 -> C-Chain
///   messages can be signed (ICTT needs one to register).
/// - `Rail.Erc20` (C-Chain fallback): `PayRouter` hands over USDC as an ERC-20 via `payErc20`.
/// - `Rail.Minter` (Ulak L1, one-way bridge, in use): `UlakGateway` locks USDC on C-Chain and
///   `UlakMinter` mints it here as native USDC and calls `receiveFromMinter`. Refunds cannot go
///   back to C-Chain yet, so `refund` reverts and refunds stay queued.
///
/// Accounting is always in USDC base units (6 decimals, `amountUsdc6`). On the native rail
/// money in is `msg.value / 1e12` and money out is always `amountUsdc6 * 1e12`, so no
/// remainder is ever created when funds are bridged back to C-Chain.
///
/// Business errors (unverified buyer or seller, unknown/closed invoice, wrong seller,
/// overpayment) never revert: a revert in `receiveTokens` would make ICTT send the funds to the
/// fallback recipient with no record of whose they are. Instead the amount is put in a refund
/// queue, and an operator calls `refund` to send it back to the buyer's C-Chain address.
contract InvoiceBook is INativeSendAndCallReceiver, Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;
    using SafeCast for uint256;

    /// @notice 18-decimal native token units per 6-decimal USDC unit.
    uint256 public constant SCALE = 1e12;
    /// @notice Smallest invoice amount: 0.01 USDC (N-2), the same as PayRouter.MIN_PAYMENT_USDC6,
    /// so every invoice can be paid in one payment the router accepts.
    uint256 public constant MIN_INVOICE_USDC6 = 10_000;

    enum Rail {
        Native,
        Erc20,
        Minter
    }

    /// @dev `None` marks an id that was never issued.
    enum Status {
        None,
        Open,
        Partial,
        Paid,
        Cancelled
    }

    enum RefundReason {
        BuyerNotVerified,
        InvalidInvoice,
        Overpayment,
        SellerNotVerified
    }

    struct Invoice {
        address seller;
        Status status;
        uint64 createdAt;
        uint128 amountUsdc6;
        uint128 paidUsdc6;
        bytes32 ref;
    }

    struct Refund {
        address buyer;
        uint96 amountUsdc6;
        uint64 invoiceId;
        RefundReason reason;
        bool done;
    }

    // ---- configuration -------------------------------------------------------------------

    Rail public immutable RAIL;
    IKycGate public immutable KYC;

    /// @notice Native rail: the ICTT NativeTokenRemote on this L1.
    address public immutable NATIVE_TOKEN_REMOTE;
    /// @notice Native rail: blockchain ID (bytes32, not EVM chain id) of the C-Chain home.
    bytes32 public immutable HOME_BLOCKCHAIN_ID;
    /// @notice Native rail: the ICTT ERC20TokenHome on C-Chain.
    address public immutable TOKEN_HOME;

    /// @notice ERC-20 rail: the USDC token.
    IERC20 public immutable USDC;

    /// @notice The C-Chain PayRouter. Set once after it is deployed (it hashes this contract's
    /// address into every payment nonce, so it has to be deployed after this one).
    address public payRouter;

    /// @notice Gas for the Teleporter message that carries a refund back to C-Chain.
    uint256 public refundRequiredGasLimit;

    mapping(address account => bool) public isOperator;

    /// @notice Minter rail: the UlakMinter on this L1. Set once, after it is deployed (it takes
    /// this contract's address in its constructor).
    address public minter;

    // ---- state -------------------------------------------------------------------------

    uint256 public nextInvoiceId = 1;
    mapping(uint256 invoiceId => Invoice) private _invoices;
    Refund[] private _refunds;
    mapping(address seller => uint256 amountUsdc6) public sellerBalanceUsdc6;

    // ---- events ------------------------------------------------------------------------

    event InvoiceCreated(
        uint256 indexed invoiceId, address indexed seller, uint256 amountUsdc6, bytes32 ref
    );
    event InvoiceCancelled(uint256 indexed invoiceId);
    event PaymentApplied(
        uint256 indexed invoiceId,
        address indexed buyer,
        address indexed seller,
        uint256 appliedUsdc6,
        uint256 paidUsdc6,
        Status status
    );
    event RefundQueued(
        uint256 indexed refundId,
        address indexed buyer,
        uint256 indexed invoiceId,
        uint256 amountUsdc6,
        RefundReason reason
    );
    event RefundSent(uint256 indexed refundId, address indexed buyer, uint256 amountUsdc6);
    event Withdrawn(address indexed seller, uint256 amountUsdc6);
    event PayRouterSet(address indexed payRouter);
    event OperatorSet(address indexed account, bool enabled);
    event RefundRequiredGasLimitSet(uint256 gasLimit);
    event MinterSet(address indexed minter);

    // ---- errors ------------------------------------------------------------------------

    error InvalidConfig();
    error WrongRail();
    error NotVerified(address account);
    error ZeroAmount();
    error BelowMinimumInvoice();
    error NotSeller();
    error NotOpen();
    error NotOperator();
    error NotPayRouter();
    error PayRouterAlreadySet();
    error RefundDone();
    error NothingToWithdraw();
    error OnlyRemote();
    error WrongSourceChain();
    error WrongTokenHome();
    error WrongRouter();
    error NotWholeUsdcUnit();
    error NotMinter();
    error MinterAlreadySet();
    error RefundBridgeUnavailable();

    /// @param nativeTokenRemote_ / homeBlockchainId_ / tokenHome_ Native rail only, else zero.
    /// @param usdc_ ERC-20 rail only, else zero.
    /// @dev Minter rail: every rail-specific argument is zero; the minter is set with `setMinter`.
    constructor(
        address initialOwner,
        IKycGate kyc_,
        Rail rail_,
        address nativeTokenRemote_,
        bytes32 homeBlockchainId_,
        address tokenHome_,
        IERC20 usdc_,
        uint256 refundRequiredGasLimit_
    ) Ownable(initialOwner) {
        if (address(kyc_) == address(0)) revert InvalidConfig();
        if (rail_ == Rail.Native) {
            if (
                nativeTokenRemote_ == address(0) || homeBlockchainId_ == bytes32(0)
                    || tokenHome_ == address(0) || address(usdc_) != address(0)
                    || refundRequiredGasLimit_ == 0
            ) revert InvalidConfig();
        } else if (rail_ == Rail.Erc20) {
            if (
                address(usdc_) == address(0) || nativeTokenRemote_ != address(0)
                    || homeBlockchainId_ != bytes32(0) || tokenHome_ != address(0)
            ) revert InvalidConfig();
        } else {
            if (
                address(usdc_) != address(0) || nativeTokenRemote_ != address(0)
                    || homeBlockchainId_ != bytes32(0) || tokenHome_ != address(0)
            ) revert InvalidConfig();
        }
        RAIL = rail_;
        KYC = kyc_;
        NATIVE_TOKEN_REMOTE = nativeTokenRemote_;
        HOME_BLOCKCHAIN_ID = homeBlockchainId_;
        TOKEN_HOME = tokenHome_;
        USDC = usdc_;
        refundRequiredGasLimit = refundRequiredGasLimit_;
    }

    // ---- admin -------------------------------------------------------------------------

    function setPayRouter(address payRouter_) external onlyOwner {
        if (payRouter != address(0)) revert PayRouterAlreadySet();
        if (payRouter_ == address(0)) revert InvalidConfig();
        payRouter = payRouter_;
        emit PayRouterSet(payRouter_);
    }

    /// @notice Minter rail: set the UlakMinter. Once only.
    function setMinter(address minter_) external onlyOwner {
        if (RAIL != Rail.Minter) revert WrongRail();
        if (minter != address(0)) revert MinterAlreadySet();
        if (minter_ == address(0)) revert InvalidConfig();
        minter = minter_;
        emit MinterSet(minter_);
    }

    function setOperator(address account, bool enabled) external onlyOwner {
        isOperator[account] = enabled;
        emit OperatorSet(account, enabled);
    }

    function setRefundRequiredGasLimit(uint256 gasLimit) external onlyOwner {
        if (gasLimit == 0) revert InvalidConfig();
        refundRequiredGasLimit = gasLimit;
        emit RefundRequiredGasLimitSet(gasLimit);
    }

    // ---- sellers -----------------------------------------------------------------------

    /// @notice Issue an invoice. The caller is the seller and must be KYC-verified.
    /// @param amountUsdc6 Invoice total in USDC base units (6 decimals).
    /// @param ref Off-chain invoice reference (e.g. the invoice number), for accounting.
    function createInvoice(uint128 amountUsdc6, bytes32 ref) external returns (uint256 invoiceId) {
        if (!KYC.isVerified(msg.sender)) revert NotVerified(msg.sender);
        if (amountUsdc6 < MIN_INVOICE_USDC6) revert BelowMinimumInvoice();
        invoiceId = nextInvoiceId++;
        _invoices[invoiceId] = Invoice({
            seller: msg.sender,
            status: Status.Open,
            createdAt: uint64(block.timestamp),
            amountUsdc6: amountUsdc6,
            paidUsdc6: 0,
            ref: ref
        });
        emit InvoiceCreated(invoiceId, msg.sender, amountUsdc6, ref);
    }

    /// @notice Cancel an invoice that has not received any payment.
    function cancelInvoice(uint256 invoiceId) external {
        Invoice storage inv = _invoices[invoiceId];
        if (inv.seller != msg.sender) revert NotSeller();
        if (inv.status != Status.Open) revert NotOpen();
        inv.status = Status.Cancelled;
        emit InvoiceCancelled(invoiceId);
    }

    /// @notice Withdraw everything credited to the caller from paid invoices (pull payment).
    function withdraw() external nonReentrant {
        uint256 amountUsdc6 = sellerBalanceUsdc6[msg.sender];
        if (amountUsdc6 == 0) revert NothingToWithdraw();
        sellerBalanceUsdc6[msg.sender] = 0;
        emit Withdrawn(msg.sender, amountUsdc6);
        if (RAIL == Rail.Erc20) {
            USDC.safeTransfer(msg.sender, amountUsdc6);
        } else {
            // Native and Minter rails: native USDC on the L1.
            Address.sendValue(payable(msg.sender), amountUsdc6 * SCALE);
        }
    }

    // ---- payment entry points ----------------------------------------------------------

    /// @inheritdoc INativeSendAndCallReceiver
    /// @dev Native rail. Only source checks revert (they mean the payment is not genuine);
    /// every business error ends in the refund queue.
    function receiveTokens(
        bytes32 sourceBlockchainID,
        address originTokenTransferrerAddress,
        address originSenderAddress,
        bytes calldata payload
    ) external payable nonReentrant {
        if (RAIL != Rail.Native) revert WrongRail();
        if (msg.sender != NATIVE_TOKEN_REMOTE) revert OnlyRemote();
        if (sourceBlockchainID != HOME_BLOCKCHAIN_ID) revert WrongSourceChain();
        if (originTokenTransferrerAddress != TOKEN_HOME) revert WrongTokenHome();
        if (originSenderAddress != payRouter || originSenderAddress == address(0)) {
            revert WrongRouter();
        }
        // ICTT scales 6-decimal USDC by 1e12, so a genuine transfer is always a whole multiple.
        if (msg.value == 0) revert ZeroAmount();
        if (msg.value % SCALE != 0) revert NotWholeUsdcUnit();

        (uint256 invoiceId, address seller, address buyer) =
            abi.decode(payload, (uint256, address, address));
        _applyPayment(invoiceId, seller, buyer, msg.value / SCALE);
    }

    /// @notice Minter rail: a payment bridged by UlakGateway and minted by UlakMinter, which
    /// sends the minted native USDC as `msg.value`. Only source checks revert; every business
    /// error ends in the refund queue (a revert would undo the mint and leave the message failed
    /// in Teleporter).
    function receiveFromMinter(uint256 invoiceId, address seller, address buyer)
        external
        payable
        nonReentrant
    {
        if (RAIL != Rail.Minter) revert WrongRail();
        if (msg.sender != minter || msg.sender == address(0)) revert NotMinter();
        if (msg.value == 0) revert ZeroAmount();
        if (msg.value % SCALE != 0) revert NotWholeUsdcUnit();
        _applyPayment(invoiceId, seller, buyer, msg.value / SCALE);
    }

    /// @notice ERC-20 rail. Kept for the C-Chain fallback plan (decision point K2); no router
    /// calls it today. Pulls `amountUsdc6` USDC from `payRouter`.
    function payErc20(uint256 invoiceId, address seller, address buyer, uint256 amountUsdc6)
        external
        nonReentrant
    {
        if (RAIL != Rail.Erc20) revert WrongRail();
        if (msg.sender != payRouter || msg.sender == address(0)) revert NotPayRouter();
        if (amountUsdc6 == 0) revert ZeroAmount();
        USDC.safeTransferFrom(msg.sender, address(this), amountUsdc6);
        _applyPayment(invoiceId, seller, buyer, amountUsdc6);
    }

    // ---- refunds -----------------------------------------------------------------------

    /// @notice Send a queued refund back to the buyer's C-Chain address. On the native rail
    /// it is bridged with `NativeTokenRemote.send`; the operator pays the L1 gas. Refunds never
    /// go to the buyer's L1 address: buyers are not on the txAllowList and could not move it.
    /// On the Minter rail there is no way back to C-Chain yet: it reverts and the refund stays
    /// queued, untouched, until an L1 -> C-Chain exit exists.
    function refund(uint256 refundId) external nonReentrant {
        if (RAIL == Rail.Minter) revert RefundBridgeUnavailable();
        if (!isOperator[msg.sender]) revert NotOperator();
        Refund storage r = _refunds[refundId];
        if (r.done) revert RefundDone();
        r.done = true;
        address buyer = r.buyer;
        uint256 amountUsdc6 = r.amountUsdc6;
        emit RefundSent(refundId, buyer, amountUsdc6);

        if (RAIL == Rail.Native) {
            INativeTokenTransferrer(NATIVE_TOKEN_REMOTE).send{value: amountUsdc6 * SCALE}(
                SendTokensInput({
                    destinationBlockchainID: HOME_BLOCKCHAIN_ID,
                    destinationTokenTransferrerAddress: TOKEN_HOME,
                    recipient: buyer,
                    primaryFeeTokenAddress: address(0),
                    primaryFee: 0,
                    secondaryFee: 0,
                    requiredGasLimit: refundRequiredGasLimit,
                    multiHopFallback: address(0)
                })
            );
        } else {
            USDC.safeTransfer(buyer, amountUsdc6);
        }
    }

    // ---- views -------------------------------------------------------------------------

    function getInvoice(uint256 invoiceId) external view returns (Invoice memory) {
        return _invoices[invoiceId];
    }

    function getRefund(uint256 refundId) external view returns (Refund memory) {
        return _refunds[refundId];
    }

    function refundCount() external view returns (uint256) {
        return _refunds.length;
    }

    // ---- core --------------------------------------------------------------------------

    /// @dev Payment core shared by both rails. The funds are already held by this contract.
    function _applyPayment(uint256 invoiceId, address seller, address buyer, uint256 amountUsdc6)
        private
    {
        if (!KYC.isVerified(buyer)) {
            _queueRefund(buyer, amountUsdc6, invoiceId, RefundReason.BuyerNotVerified);
            return;
        }

        Invoice storage inv = _invoices[invoiceId];
        Status status = inv.status;
        // `status` is None for ids never issued, which also rules out seller == address(0).
        if ((status != Status.Open && status != Status.Partial) || inv.seller != seller) {
            _queueRefund(buyer, amountUsdc6, invoiceId, RefundReason.InvalidInvoice);
            return;
        }
        // A seller whose KYC was revoked after issuing the invoice is not paid.
        if (!KYC.isVerified(seller)) {
            _queueRefund(buyer, amountUsdc6, invoiceId, RefundReason.SellerNotVerified);
            return;
        }

        uint256 remaining = inv.amountUsdc6 - inv.paidUsdc6;
        uint256 applied = amountUsdc6 < remaining ? amountUsdc6 : remaining;
        // casting to 'uint128' is safe because applied <= remaining <= amountUsdc6 (a uint128)
        // forge-lint: disable-next-line(unsafe-typecast)
        uint128 paid = inv.paidUsdc6 + uint128(applied);
        Status newStatus = paid == inv.amountUsdc6 ? Status.Paid : Status.Partial;
        inv.paidUsdc6 = paid;
        inv.status = newStatus;
        sellerBalanceUsdc6[seller] += applied;
        emit PaymentApplied(invoiceId, buyer, seller, applied, paid, newStatus);

        if (amountUsdc6 > applied) {
            _queueRefund(buyer, amountUsdc6 - applied, invoiceId, RefundReason.Overpayment);
        }
    }

    function _queueRefund(
        address buyer,
        uint256 amountUsdc6,
        uint256 invoiceId,
        RefundReason reason
    ) private {
        uint256 refundId = _refunds.length;
        // The invoice id comes from the payer's payload and may be any uint256; it must not
        // make this path revert. Out-of-range ids are stored saturated (the event keeps the
        // full value). amountUsdc6 always fits: 2^96 base units is ~7.9e22 USDC.
        // casting to 'uint64' is safe because the larger case is handled first
        // forge-lint: disable-next-line(unsafe-typecast)
        uint64 storedInvoiceId = invoiceId > type(uint64).max ? type(uint64).max : uint64(invoiceId);
        _refunds.push(
            Refund({
                buyer: buyer,
                amountUsdc6: amountUsdc6.toUint96(),
                invoiceId: storedInvoiceId,
                reason: reason,
                done: false
            })
        );
        emit RefundQueued(refundId, buyer, invoiceId, amountUsdc6, reason);
    }
}
