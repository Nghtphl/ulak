// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

import {TeleporterMessageInput} from "@teleporter/ITeleporterMessenger.sol";

/// @notice TEST MOCK of TeleporterMessenger for two "chains" living in one EVM.
/// `sendCrossChainMessage` stores the message with the sender's chain (set with `setChainOf`).
/// `deliver` plays the relayer + destination messenger: it calls
/// `receiveTeleporterMessage(sourceBlockchainID, originSender, message)` on the destination with
/// exactly `requiredGasLimit` gas, like TeleporterMessenger._handleInitialMessageExecution. A
/// failed execution stays undelivered (Teleporter keeps it for retryMessageExecution).
/// Fees are not supported (ICTT is used with zero fees here).
contract MockTeleporterMessenger {
    struct Message {
        bytes32 sourceBlockchainID;
        address originSender;
        bytes32 destinationBlockchainID;
        address destinationAddress;
        uint256 requiredGasLimit;
        bytes message;
        bool delivered;
    }

    Message[] public messages;
    mapping(address app => bytes32 blockchainID) public chainOf;

    function setChainOf(address app, bytes32 blockchainID) external {
        chainOf[app] = blockchainID;
    }

    function sendCrossChainMessage(TeleporterMessageInput calldata input)
        external
        returns (bytes32)
    {
        require(input.feeInfo.amount == 0, "MockTeleporterMessenger: fees not supported");
        require(chainOf[msg.sender] != bytes32(0), "MockTeleporterMessenger: unknown sender chain");
        messages.push(
            Message({
                sourceBlockchainID: chainOf[msg.sender],
                originSender: msg.sender,
                destinationBlockchainID: input.destinationBlockchainID,
                destinationAddress: input.destinationAddress,
                requiredGasLimit: input.requiredGasLimit,
                message: input.message,
                delivered: false
            })
        );
        return bytes32(messages.length);
    }

    function messageCount() external view returns (uint256) {
        return messages.length;
    }

    function deliver(uint256 index) external returns (bool success) {
        Message storage m = messages[index];
        require(!m.delivered, "MockTeleporterMessenger: already delivered");
        require(
            gasleft() >= m.requiredGasLimit + 50_000, "MockTeleporterMessenger: insufficient gas"
        );
        bytes memory payload = abi.encodeWithSignature(
            "receiveTeleporterMessage(bytes32,address,bytes)",
            m.sourceBlockchainID,
            m.originSender,
            m.message
        );
        uint256 gasLimit = m.requiredGasLimit;
        address destination = m.destinationAddress;
        assembly {
            success := call(gasLimit, destination, 0, add(payload, 0x20), mload(payload), 0, 0)
        }
        if (success) m.delivered = true;
    }
}
