// Vendored from https://github.com/ava-labs/icm-contracts/blob/dac65983fb956586aebeadab1c4290d2f87927b4/contracts/ictt/interfaces/INativeTokenTransferrer.sol
// Release tag: v1.0.9, commit: dac65983fb956586aebeadab1c4290d2f87927b4
// Copied unmodified below this header. License: Ava Labs Ecosystem License 1.1 (see src/vendor/icm-contracts/LICENSE).

// (c) 2024, Ava Labs, Inc. All rights reserved.
// See the file LICENSE for licensing terms.

// SPDX-License-Identifier: LicenseRef-Ecosystem

pragma solidity 0.8.25;

import {ITokenTransferrer, SendTokensInput, SendAndCallInput} from "./ITokenTransferrer.sol";

/**
 * @notice Interface for an Avalanche interchain token transferrer that sends native tokens to another chain.
 *
 * @custom:security-contact https://github.com/ava-labs/icm-contracts/blob/main/SECURITY.md
 */
interface INativeTokenTransferrer is ITokenTransferrer {
    /**
     * @notice Sends native tokens to the specified destination.
     * @param input Specifies information for delivery of the tokens
     */
    function send(
        SendTokensInput calldata input
    ) external payable;

    /**
     * @notice Sends native tokens to the specified destination to be used in a smart contract interaction.
     * @param input Specifies information for delivery of the tokens to the remote contract and contract to be called
     * on the remote chain.
     */
    function sendAndCall(
        SendAndCallInput calldata input
    ) external payable;
}
