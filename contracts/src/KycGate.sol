// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {IKycGate} from "./interfaces/IKycGate.sol";

/// @title KycGate
/// @notice Registry of addresses that passed KYC off-chain.
/// @dev Contract-level KYC. On the Ulak L1, everyone who sends transactions (sellers,
/// accountants, operators) is also gated at protocol level by the txAllowList precompile;
/// buyers only sign, so `InvoiceBook` checks them here instead. The platform owner
/// approves sellers here in the same step as adding them to the txAllowList.
contract KycGate is IKycGate, Ownable2Step {
    mapping(address account => bool verified) private _verified;

    event VerificationSet(address indexed account, bool verified);

    error ZeroAddress();

    constructor(address initialOwner) Ownable(initialOwner) {}

    /// @notice Approve or revoke one account.
    function setVerified(address account, bool verified) external onlyOwner {
        _set(account, verified);
    }

    /// @notice Approve or revoke several accounts at once.
    function setVerifiedBatch(address[] calldata accounts, bool verified) external onlyOwner {
        for (uint256 i = 0; i < accounts.length; ++i) {
            _set(accounts[i], verified);
        }
    }

    /// @inheritdoc IKycGate
    function isVerified(address account) external view returns (bool) {
        return _verified[account];
    }

    function _set(address account, bool verified) private {
        if (account == address(0)) revert ZeroAddress();
        _verified[account] = verified;
        emit VerificationSet(account, verified);
    }
}
