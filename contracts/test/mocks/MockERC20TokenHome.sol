// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {SendAndCallInput} from "@ictt/interfaces/ITokenTransferrer.sol";

/// @notice TEST MOCK of ICTT ERC20TokenHome (icm-contracts v1.0.9) used until the real Home is
/// deployed on Fuji (Paket 3). `sendAndCall` applies the same input checks as
/// TokenHome._validateSendAndCallInput / _sendAndCall (same revert strings), pulls `amount`
/// from the caller like ERC20TokenHome, and emits the same `TokensAndCallSent` event.
/// It does not send a Teleporter message.
contract MockERC20TokenHome {
    using SafeERC20 for IERC20;

    event TokensAndCallSent(
        bytes32 indexed teleporterMessageID,
        address indexed sender,
        SendAndCallInput input,
        uint256 amount
    );

    IERC20 public immutable token;
    uint256 public messageCount;
    SendAndCallInput internal _lastInput;

    constructor(IERC20 token_) {
        token = token_;
    }

    function lastInput() external view returns (SendAndCallInput memory) {
        return _lastInput;
    }

    function sendAndCall(SendAndCallInput calldata input, uint256 amount) external {
        require(input.recipientContract != address(0), "TokenHome: zero recipient contract address");
        require(input.requiredGasLimit > 0, "TokenHome: zero required gas limit");
        require(input.recipientGasLimit > 0, "TokenHome: zero recipient gas limit");
        require(
            input.recipientGasLimit < input.requiredGasLimit,
            "TokenHome: invalid recipient gas limit"
        );
        require(input.fallbackRecipient != address(0), "TokenHome: zero fallback recipient address");
        require(input.secondaryFee == 0, "TokenHome: non-zero secondary fee");
        require(input.multiHopFallback == address(0), "TokenHome: non-zero multi-hop fallback");

        token.safeTransferFrom(msg.sender, address(this), amount);
        _lastInput = input;
        bytes32 messageId = keccak256(abi.encode(address(this), ++messageCount));
        emit TokensAndCallSent(messageId, msg.sender, input, amount);
    }
}
