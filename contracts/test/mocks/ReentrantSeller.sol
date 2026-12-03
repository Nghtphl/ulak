// SPDX-License-Identifier: MIT
pragma solidity 0.8.25;

import {InvoiceBook} from "../../src/InvoiceBook.sol";

/// @notice TEST: a seller contract that tries to re-enter InvoiceBook when it receives value.
contract ReentrantSeller {
    InvoiceBook public immutable book;
    bytes public reentryError;
    uint256 public reentryAttempts;
    bool public reentrySucceeded;
    bool public reenterReceiveTokens;

    constructor(InvoiceBook book_) {
        book = book_;
    }

    function setReenterReceiveTokens(bool value) external {
        reenterReceiveTokens = value;
    }

    function createInvoice(uint128 amountUsdc6) external returns (uint256) {
        return book.createInvoice(amountUsdc6, bytes32("REENTRANT"));
    }

    function withdraw() external {
        book.withdraw();
    }

    receive() external payable {
        if (reentryAttempts > 0) return;
        ++reentryAttempts;
        if (reenterReceiveTokens) {
            try book.receiveTokens(bytes32(0), address(0), address(0), "") {
                reentrySucceeded = true;
            } catch (bytes memory err) {
                reentryError = err;
            }
        } else {
            try book.withdraw() {
                reentrySucceeded = true;
            } catch (bytes memory err) {
                reentryError = err;
            }
        }
    }
}
