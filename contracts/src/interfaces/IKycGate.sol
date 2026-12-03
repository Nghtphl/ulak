// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

/// @notice Read side of the Ulak KYC registry.
interface IKycGate {
    /// @return True if `account` passed KYC and may take part in Ulak flows.
    function isVerified(address account) external view returns (bool);
}
