// Vendored from https://github.com/ava-labs/icm-contracts/blob/dac65983fb956586aebeadab1c4290d2f87927b4/contracts/teleporter/ITeleporterReceiver.sol
// Release tag: v1.0.9, commit: dac65983fb956586aebeadab1c4290d2f87927b4
// Copied unmodified below this header. License: Ava Labs Ecosystem License 1.1 (see src/vendor/icm-contracts/LICENSE).

// (c) 2022-2023, Ava Labs, Inc. All rights reserved.
// See the file LICENSE for licensing terms.

// SPDX-License-Identifier: LicenseRef-Ecosystem

pragma solidity 0.8.25;

/**
 * @dev Interface that cross-chain applications must implement to receive messages from Teleporter.
 *
 * @custom:security-contact https://github.com/ava-labs/icm-contracts/blob/main/SECURITY.md
 */
interface ITeleporterReceiver {
    /**
     * @dev Called by TeleporterMessenger on the receiving chain.
     *
     * @param sourceBlockchainID is provided by the TeleporterMessenger contract.
     * @param originSenderAddress is provided by the TeleporterMessenger contract.
     * @param message is the TeleporterMessage payload set by the sender.
     */
    function receiveTeleporterMessage(
        bytes32 sourceBlockchainID,
        address originSenderAddress,
        bytes calldata message
    ) external;
}
