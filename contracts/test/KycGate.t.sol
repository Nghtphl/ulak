// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

import {Test} from "forge-std/Test.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {KycGate} from "../src/KycGate.sol";

contract KycGateTest is Test {
    KycGate internal kyc;
    address internal owner = makeAddr("owner");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");

    function setUp() public {
        kyc = new KycGate(owner);
    }

    function test_DefaultIsUnverified() public view {
        assertFalse(kyc.isVerified(alice));
    }

    function test_OwnerCanVerifyAndRevoke() public {
        vm.expectEmit(address(kyc));
        emit KycGate.VerificationSet(alice, true);
        vm.prank(owner);
        kyc.setVerified(alice, true);
        assertTrue(kyc.isVerified(alice));

        vm.prank(owner);
        kyc.setVerified(alice, false);
        assertFalse(kyc.isVerified(alice));
    }

    function test_Batch() public {
        address[] memory list = new address[](2);
        list[0] = alice;
        list[1] = bob;
        vm.prank(owner);
        kyc.setVerifiedBatch(list, true);
        assertTrue(kyc.isVerified(alice));
        assertTrue(kyc.isVerified(bob));
    }

    function test_RevertWhen_NotOwner() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, alice));
        vm.prank(alice);
        kyc.setVerified(alice, true);
    }

    function test_RevertWhen_ZeroAddress() public {
        vm.expectRevert(KycGate.ZeroAddress.selector);
        vm.prank(owner);
        kyc.setVerified(address(0), true);
    }

    function test_OwnershipIsTwoStep() public {
        vm.prank(owner);
        kyc.transferOwnership(alice);
        assertEq(kyc.owner(), owner);
        vm.prank(alice);
        kyc.acceptOwnership();
        assertEq(kyc.owner(), alice);
    }
}
