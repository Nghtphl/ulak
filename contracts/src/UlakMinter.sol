// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ITeleporterReceiver} from "@teleporter/ITeleporterReceiver.sol";
import {
    INativeMinter
} from "@avalabs/subnet-evm-contracts@1.2.2/contracts/interfaces/INativeMinter.sol";
import {InvoiceBook} from "./InvoiceBook.sol";

/// @title UlakMinter
/// @notice One-way bridge, Ulak L1 side. Receives `UlakGateway` payments from C-Chain through
/// Teleporter, mints the same amount of native USDC with the nativeMinter precompile and pays the
/// invoice in `InvoiceBook`, in one call.
/// @dev Only a message that passes all three source checks is accepted: sent by the L1's
/// TeleporterMessenger, from the Fuji C-Chain, by the gateway. Anything else reverts, so nothing
/// is minted. The gateway locked the USDC before sending, so every minted coin is backed.
///
/// Mint and delivery are atomic: if `InvoiceBook.receiveFromMinter` reverts (or the call runs out
/// of gas), the mint is undone with it. Teleporter then stores the message as failed and anyone
/// can execute it again with `retryMessageExecution`.
///
/// The Teleporter message ID is not passed to the receiver in Teleporter v1
/// (`receiveTeleporterMessage(sourceBlockchainID, originSenderAddress, message)`), so it is not in
/// `MintedForInvoice`; the same transaction's `ReceiveCrossChainMessage` event carries it.
///
/// There is no `receive()`: the mint writes the balance directly, and stray native transfers are
/// rejected.
contract UlakMinter is ITeleporterReceiver, Ownable2Step {
    /// @notice 18-decimal native units per 6-decimal USDC unit.
    uint256 public constant SCALE = 1e12;
    /// @notice Subnet-EVM nativeMinter precompile.
    INativeMinter public constant NATIVE_MINTER =
        INativeMinter(0x0200000000000000000000000000000000000001);

    /// @notice TeleporterMessenger on this L1.
    address public immutable TELEPORTER;
    /// @notice Blockchain ID (bytes32) of the Fuji C-Chain.
    bytes32 public immutable SOURCE_BLOCKCHAIN_ID;
    InvoiceBook public immutable INVOICE_BOOK;

    /// @notice UlakGateway on C-Chain. Set once, after the gateway is deployed.
    address public gateway;

    /// @notice USDC minted for payments (6 decimals). Equals UlakGateway.totalPaidUsdc6 once
    /// every sent message is delivered.
    uint256 public totalMintedUsdc6;

    event GatewaySet(address indexed gateway);
    event MintedForInvoice(uint256 indexed invoiceId, address indexed buyer, uint256 amountUsdc6);

    error InvalidConfig();
    error GatewayAlreadySet();
    error GatewayNotSet();
    error NotTeleporter();
    error WrongSourceChain();
    error WrongOriginSender();
    error ZeroAmount();

    constructor(
        address initialOwner,
        address teleporter_,
        bytes32 sourceBlockchainId_,
        InvoiceBook invoiceBook_
    ) Ownable(initialOwner) {
        if (
            teleporter_ == address(0) || sourceBlockchainId_ == bytes32(0)
                || address(invoiceBook_) == address(0)
        ) {
            revert InvalidConfig();
        }
        TELEPORTER = teleporter_;
        SOURCE_BLOCKCHAIN_ID = sourceBlockchainId_;
        INVOICE_BOOK = invoiceBook_;
    }

    /// @notice Set the C-Chain gateway. Once only.
    function setGateway(address gateway_) external onlyOwner {
        if (gateway != address(0)) revert GatewayAlreadySet();
        if (gateway_ == address(0)) revert InvalidConfig();
        gateway = gateway_;
        emit GatewaySet(gateway_);
    }

    /// @inheritdoc ITeleporterReceiver
    /// @dev `message` is `abi.encode(invoiceId, seller, buyer, amountUsdc6)` from UlakGateway.pay.
    function receiveTeleporterMessage(
        bytes32 sourceBlockchainID,
        address originSenderAddress,
        bytes calldata message
    ) external {
        if (msg.sender != TELEPORTER) revert NotTeleporter();
        if (sourceBlockchainID != SOURCE_BLOCKCHAIN_ID) revert WrongSourceChain();
        address gateway_ = gateway;
        if (gateway_ == address(0)) revert GatewayNotSet();
        if (originSenderAddress != gateway_) revert WrongOriginSender();

        (uint256 invoiceId, address seller, address buyer, uint256 amountUsdc6) =
            abi.decode(message, (uint256, address, address, uint256));
        if (amountUsdc6 == 0) revert ZeroAmount();

        totalMintedUsdc6 += amountUsdc6;
        uint256 value = amountUsdc6 * SCALE;
        // Emitted first (checks-effects-interactions); if either call reverts, so does the event.
        emit MintedForInvoice(invoiceId, buyer, amountUsdc6);
        NATIVE_MINTER.mintNativeCoin(address(this), value);
        INVOICE_BOOK.receiveFromMinter{value: value}(invoiceId, seller, buyer);
    }
}
