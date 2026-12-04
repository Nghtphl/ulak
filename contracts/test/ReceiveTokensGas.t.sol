// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

// Measures the minimum gas `InvoiceBook.receiveTokens` needs, per path, to size
// `recipientGasLimit` (technical note §1.3). For each path it binary-searches the smallest
// gas limit at which the ICTT-like exact-gas call (MockNativeTokenRemote.deliver, same as
// CallUtils._callWithExactGasAndValue) succeeds.
//
// MUST run with --isolate so every deliver() is its own transaction with cold storage:
//   forge test --isolate --match-contract ReceiveTokensGasTest -vv
// Without --isolate the numbers come out ~10% too low (warm slots and accounts).

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {KycGate} from "../src/KycGate.sol";
import {IKycGate} from "../src/interfaces/IKycGate.sol";
import {InvoiceBook} from "../src/InvoiceBook.sol";
import {MockNativeTokenRemote} from "./mocks/MockNativeTokenRemote.sol";

contract ReceiveTokensGasTest is Test {
    bytes32 internal constant HOME_ID =
        0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5;

    KycGate internal kyc;
    MockNativeTokenRemote internal remote;
    InvoiceBook internal book;
    address internal owner = makeAddr("owner");
    address internal tokenHome = makeAddr("tokenHome");
    address internal router = makeAddr("payRouter");
    address internal treasury = makeAddr("treasury");
    address internal seller = makeAddr("seller");
    address internal buyer = makeAddr("buyer");
    address internal unverified = makeAddr("unverified");

    function setUp() public {
        kyc = new KycGate(owner);
        remote = new MockNativeTokenRemote();
        book = new InvoiceBook(
            owner,
            IKycGate(address(kyc)),
            InvoiceBook.Rail.Native,
            address(remote),
            HOME_ID,
            tokenHome,
            IERC20(address(0)),
            250_000
        );
        vm.startPrank(owner);
        book.setPayRouter(router);
        kyc.setVerified(seller, true);
        kyc.setVerified(buyer, true);
        vm.stopPrank();
    }

    function _invoice(uint128 amount) internal returns (uint256 id) {
        vm.prank(seller);
        id = book.createInvoice(amount, bytes32("INV"));
    }

    /// @dev Seed a payment directly (not measured).
    function _seed(uint256 id, address buyer_, uint256 usdc6) internal {
        vm.deal(address(remote), usdc6 * 1e12);
        vm.prank(address(remote));
        book.receiveTokens{value: usdc6 * 1e12}(
            HOME_ID, tokenHome, router, abi.encode(id, seller, buyer_)
        );
    }

    function _deliver(uint256 id, address buyer_, uint256 usdc6, uint256 gasLimit)
        internal
        returns (bool ok)
    {
        ok = remote.deliver(
            HOME_ID,
            tokenHome,
            router,
            address(book),
            abi.encode(id, seller, buyer_),
            gasLimit,
            treasury,
            usdc6 * 1e12
        );
    }

    function _minGas(uint256 id, address buyer_, uint256 usdc6) internal returns (uint256) {
        uint256 lo = 20_000;
        uint256 hi = 400_000;
        while (lo < hi) {
            uint256 mid = (lo + hi) / 2;
            uint256 snap = vm.snapshotState();
            vm.deal(address(remote), usdc6 * 1e12);
            bool ok = _deliver(id, buyer_, usdc6, mid);
            vm.revertToState(snap);
            if (ok) hi = mid;
            else lo = mid + 1;
        }
        return lo;
    }

    function test_Gas_ReceiveTokensPaths() public {
        // 1. Overpayment on fresh state: invoice Open -> Paid, first credit for the seller,
        //    first refund ever (array length 0 -> 1 and a new refund slot). Expected worst case.
        uint256 a = _invoice(12_000_000);
        uint256 gOverFresh = _minGas(a, buyer, 15_000_000);

        // 2. Unverified buyer on fresh state: refund queue only.
        uint256 gUnverified = _minGas(a, unverified, 7_000_000);

        // 3. Partial payment on fresh state.
        uint256 gPartial = _minGas(a, buyer, 7_000_000);

        // 6. Seller whose KYC was revoked after creating the invoice (L-2), fresh state: passes the
        //    buyer and invoice checks, fails the seller check, whole amount to the refund queue.
        vm.prank(owner);
        kyc.setVerified(seller, false);
        uint256 gSellerRevoked = _minGas(a, buyer, 7_000_000);
        vm.prank(owner);
        kyc.setVerified(seller, true);

        // 4. Overpayment when the seller already has a balance and refunds already exist.
        uint256 b = _invoice(12_000_000);
        _seed(a, buyer, 7_000_000);
        _seed(a, unverified, 1_000_000);
        _seed(b, buyer, 7_000_000);
        uint256 gOverWarm = _minGas(b, buyer, 8_000_000);

        // 5. Closing payment (Partial -> Paid, exact).
        uint256 gClose = _minGas(b, buyer, 5_000_000);

        console2.log("min recipient gas, overpayment fresh  :", gOverFresh);
        console2.log("min recipient gas, unverified buyer    :", gUnverified);
        console2.log("min recipient gas, partial fresh       :", gPartial);
        console2.log("min recipient gas, overpayment warm    :", gOverWarm);
        console2.log("min recipient gas, closing payment     :", gClose);
        console2.log("min recipient gas, seller KYC revoked  :", gSellerRevoked);

        uint256 worst = gOverFresh;
        if (gUnverified > worst) worst = gUnverified;
        if (gPartial > worst) worst = gPartial;
        if (gOverWarm > worst) worst = gOverWarm;
        if (gClose > worst) worst = gClose;
        if (gSellerRevoked > worst) worst = gSellerRevoked;
        console2.log("worst case                             :", worst);
        console2.log("worst case + 30%                       :", worst * 13 / 10);

        // Sanity: the fresh overpayment writes three zero slots (seller credit, refund array
        // length, refund entry), so it must cost more than a plain partial payment.
        assertGt(gOverFresh, gPartial);
    }
}
