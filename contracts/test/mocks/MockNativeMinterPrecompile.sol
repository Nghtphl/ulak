// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

/// @dev Sends its value to `to` with SELFDESTRUCT: no code of `to` runs (like the precompile
/// writing the balance) and, unlike the deal cheatcode, it is undone when the caller reverts.
contract ForceSend {
    constructor(address payable to) payable {
        selfdestruct(to);
    }
}

/// @notice TEST MOCK of the subnet-evm nativeMinter precompile (0x0200..01), etched with vm.etch.
/// - Mints for real: moves `amount` from this mock's own balance (fund it with vm.deal in setUp)
///   with SELFDESTRUCT, so the recipient's code does not run and a revert undoes it.
/// - Only enabled callers may mint (the precompile's allow list; Enabled/Admin/Manager can).
/// - Burns the precompile's gas: MintGasCost 30,000 + NativeCoinMintedEventGasCost 1,756
///   (subnet-evm precompile/contracts/nativeminter), so gas measurements include it.
/// Total minted is tracked so tests can check supply.
contract MockNativeMinterPrecompile {
    uint256 public constant MINT_GAS = 30_000 + 1756;

    mapping(address caller => bool) public enabled;
    uint256 public totalMinted;
    /// @notice Extra gas burnt per mint, to simulate a delivery that runs out of gas.
    uint256 public extraGas;

    function setExtraGas(uint256 gas_) external {
        extraGas = gas_;
    }

    function setEnabled(address caller, bool on) external {
        enabled[caller] = on;
    }

    function mintNativeCoin(address addr, uint256 amount) external {
        uint256 start = gasleft();
        require(enabled[msg.sender], "MockNativeMinter: not enabled");
        totalMinted += amount;
        new ForceSend{value: amount}(payable(addr));
        uint256 burn = MINT_GAS + extraGas;
        while (start - gasleft() < burn) {}
    }
}
