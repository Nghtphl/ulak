// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

import {
    WarpMessage
} from "@avalabs/subnet-evm-contracts@1.2.2/contracts/interfaces/IWarpMessenger.sol";

/// @notice TEST MOCK of the subnet-evm Warp precompile (0x0200..05), etched with vm.etch. The
/// Fuji fork has no Warp precompile (it is native code in the node), so the real
/// TeleporterMessenger.sendCrossChainMessage would revert without it.
/// - `sendWarpMessage` has the subnet-evm signature and emits the subnet-evm
///   `SendWarpMessage(address indexed sender, bytes32 indexed messageID, bytes message)` event.
///   In subnet-evm `message` is the whole unsigned Warp message and the ID is its hash; here
///   `message` is the payload and the ID is sha256(sourceChainID, sender, payload).
/// - `getBlockchainID` answers per caller, so two messengers in one EVM act as two chains.
/// - `getVerifiedWarpMessage` returns the message selected with `setPending` as if its BLS
///   signature were verified, with `originSenderAddress` = the caller. On real chains the
///   messenger has the same address on both sides; here the two messengers differ, so the mock
///   stands in for that check. No signature is checked: signing is the part that is mocked.
contract MockWarp {
    event SendWarpMessage(address indexed sender, bytes32 indexed messageID, bytes message);

    struct Sent {
        bytes32 sourceChainID;
        bytes payload;
    }

    mapping(address messenger => bytes32 blockchainID) public chainOf;
    Sent[] internal _sent;
    uint256 public pending;

    function setChainOf(address messenger, bytes32 blockchainID) external {
        chainOf[messenger] = blockchainID;
    }

    function getBlockchainID() external view returns (bytes32) {
        return chainOf[msg.sender];
    }

    function sendWarpMessage(bytes calldata payload) external returns (bytes32 messageID) {
        bytes32 source = chainOf[msg.sender];
        require(source != bytes32(0), "MockWarp: unknown chain");
        messageID = sha256(abi.encode(source, msg.sender, payload));
        _sent.push(Sent({sourceChainID: source, payload: payload}));
        emit SendWarpMessage(msg.sender, messageID, payload);
    }

    function sentCount() external view returns (uint256) {
        return _sent.length;
    }

    function sentPayload(uint256 index) external view returns (bytes memory) {
        return _sent[index].payload;
    }

    function setPending(uint256 index) external {
        require(index < _sent.length, "MockWarp: no such message");
        pending = index;
    }

    function getVerifiedWarpMessage(uint32)
        external
        view
        returns (WarpMessage memory message, bool valid)
    {
        Sent storage s = _sent[pending];
        return (
            WarpMessage({
                sourceChainID: s.sourceChainID, originSenderAddress: msg.sender, payload: s.payload
            }),
            true
        );
    }
}
