// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

import {Address} from "@openzeppelin/contracts/utils/Address.sol";
import {INativeSendAndCallReceiver} from "@ictt/interfaces/INativeSendAndCallReceiver.sol";
import {SendTokensInput} from "@ictt/interfaces/ITokenTransferrer.sol";

/// @notice TEST MOCK of ICTT NativeTokenRemote (icm-contracts v1.0.9).
/// `deliver` mirrors `NativeTokenRemoteUpgradeable._handleSendAndCall` +
/// `CallUtils._callWithExactGasAndValue`: exact-gas call to `receiveTokens`, and on failure the
/// amount goes to `fallbackRecipient`. The nativeMinter mint is replaced by `vm.deal` in tests.
/// `send` only records its input (refund path) and can be told to revert.
contract MockNativeTokenRemote {
    event CallSucceeded(address indexed recipientContract, uint256 amount);
    event CallFailed(address indexed recipientContract, uint256 amount);

    bool public revertOnSend;
    uint256 public sendCount;
    uint256 public lastSendValue;
    SendTokensInput internal _lastSendInput;

    function setRevertOnSend(bool value) external {
        revertOnSend = value;
    }

    function lastSendInput() external view returns (SendTokensInput memory) {
        return _lastSendInput;
    }

    function deliver(
        bytes32 sourceBlockchainID,
        address originTokenTransferrerAddress,
        address originSenderAddress,
        address recipientContract,
        bytes calldata recipientPayload,
        uint256 recipientGasLimit,
        address fallbackRecipient,
        uint256 amount
    ) external returns (bool success) {
        bytes memory payload = abi.encodeCall(
            INativeSendAndCallReceiver.receiveTokens,
            (
                sourceBlockchainID,
                originTokenTransferrerAddress,
                originSenderAddress,
                recipientPayload
            )
        );
        require(gasleft() >= recipientGasLimit, "CallUtils: insufficient gas");
        require(address(this).balance >= amount, "CallUtils: insufficient value");
        assembly {
            success := call(
                recipientGasLimit,
                recipientContract,
                amount,
                add(payload, 0x20),
                mload(payload),
                0,
                0
            )
        }
        if (success) {
            emit CallSucceeded(recipientContract, amount);
        } else {
            emit CallFailed(recipientContract, amount);
            Address.sendValue(payable(fallbackRecipient), amount);
        }
    }

    function send(SendTokensInput calldata input) external payable {
        require(!revertOnSend, "MockNativeTokenRemote: send reverted");
        _lastSendInput = input;
        lastSendValue = msg.value;
        ++sendCount;
    }
}
