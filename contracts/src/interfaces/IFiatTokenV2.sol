// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

/// @notice The part of Circle's FiatToken (USDC) v2.2 that Ulak uses: EIP-3009
/// `receiveWithAuthorization` with a packed signature, plus EIP-712 helpers.
/// Checked against Fuji USDC 0x5425890298aed601595a70AB815c96711a31Bc65
/// (implementation 0x6f3c4787bab4eeebf62efb8c35dc9259fdc9d9f4), whose bytecode contains these
/// selectors. Semantics: circlefin/stablecoin-evm contracts/v2/EIP3009.sol.
interface IFiatTokenV2 {
    /// @dev Reverts unless msg.sender == to ("FiatTokenV2: caller must be the payee"), so a
    /// signature naming the router as `to` can only be redeemed by the router.
    function receiveWithAuthorization(
        address from,
        address to,
        uint256 value,
        uint256 validAfter,
        uint256 validBefore,
        bytes32 nonce,
        bytes memory signature
    ) external;

    function authorizationState(address authorizer, bytes32 nonce) external view returns (bool);

    // solhint-disable-next-line func-name-mixedcase
    function DOMAIN_SEPARATOR() external view returns (bytes32);
}
