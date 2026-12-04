// F-001 (son_rotus): a resumed source-chain tx must pay the invoice on the page.
import { describe, expect, it } from "vitest";
import { pad, type Abi, type Address } from "viem";
import { ulakGatewayAbi } from "@/abi/ulakGateway";
import { payRouterAbi } from "@/abi/payRouter";
import { makeLog } from "@/test/logs";
import { paidInvoiceIdFromLogs } from "./decode";
import { receiptMismatch } from "../journey";

const GATEWAY = "0x16A5dB1BAF6Bf30e6B242Bef6E4F35C5C11cEA74" as Address;
const ROUTER = "0x00000000000000000000000000000000000000a1" as Address;
const OTHER = "0x00000000000000000000000000000000000000b2" as Address;
const BUYER = "0x00000000000000000000000000000000000000c3" as Address;
const SELLER = "0x00000000000000000000000000000000000000d4" as Address;
const N = pad("0x01", { size: 32 });

const gatewayPaid = (invoiceId: bigint, emitter: Address = GATEWAY) =>
  makeLog(ulakGatewayAbi as Abi, "PaymentSent", { invoiceId, buyer: BUYER, seller: SELLER, amountUsdc6: 10_000n, nonce: N, teleporterMessageID: N }, emitter);

describe("paidInvoiceIdFromLogs", () => {
  it("reads the invoice id from UlakGateway's PaymentSent", () => {
    expect(paidInvoiceIdFromLogs([gatewayPaid(4n)], GATEWAY)).toBe(4n);
  });
  it("reads PayRouter's PaymentSent (ictt)", () => {
    const log = makeLog(payRouterAbi as Abi, "PaymentSent", { invoiceId: 7n, buyer: BUYER, seller: SELLER, amountUsdc6: 10_000n, nonce: N }, ROUTER);
    expect(paidInvoiceIdFromLogs([log], ROUTER)).toBe(7n);
  });
  it("ignores the same event from another contract, and a tx with no payment", () => {
    expect(paidInvoiceIdFromLogs([gatewayPaid(4n, OTHER)], GATEWAY)).toBeNull();
    expect(paidInvoiceIdFromLogs([], GATEWAY)).toBeNull();
  });
});

describe("receiptMismatch", () => {
  it("accepts a payment to this invoice", () => {
    expect(receiptMismatch(2n, "2")).toBeNull();
  });
  it("drops a payment to another invoice, naming it", () => {
    expect(receiptMismatch(1n, "2")).toMatch(/pays invoice #1, not this invoice/);
  });
  it("drops a tx that is not a payment", () => {
    expect(receiptMismatch(null, "2")).toMatch(/not a payment/);
  });
});
