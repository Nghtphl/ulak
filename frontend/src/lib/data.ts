// L1 reads. Every function takes the client and addresses explicitly so it can be tested and
// reused on the server (/api/pay pre-checks) and in the browser.
import { getAbiItem, parseAbiItem, type Address, type PublicClient } from "viem";
import { invoiceBookAbi } from "@/abi/invoiceBook";
import { kycGateAbi } from "@/abi/kycGate";
import { txAllowListAbi } from "@/abi/external";
import { ulakGatewayAbi } from "@/abi/ulakGateway";
import { ulakMinterAbi } from "@/abi/ulakMinter";
import { L1_GENESIS_ALLOC_WEI, NATIVE_MINTER, TX_ALLOW_LIST } from "@/config/contracts";
import { buildLedger, type LedgerRow } from "./csv";
import type { Invoice } from "./invoice";
import { scanLogs } from "./logs";

type Reader = Pick<PublicClient, "readContract">;

export const TX_ALLOW_LIST_ROLE = ["None", "Enabled", "Admin", "Manager"] as const;

export async function getInvoice(c: Reader, book: Address, invoiceId: bigint): Promise<Invoice> {
  return (await c.readContract({ address: book, abi: invoiceBookAbi, functionName: "getInvoice", args: [invoiceId] })) as Invoice;
}

export async function sellerBalanceUsdc6(c: Reader, book: Address, seller: Address): Promise<bigint> {
  return c.readContract({ address: book, abi: invoiceBookAbi, functionName: "sellerBalanceUsdc6", args: [seller] });
}

export async function isVerified(c: Reader, kycGate: Address, account: Address): Promise<boolean> {
  return c.readContract({ address: kycGate, abi: kycGateAbi, functionName: "isVerified", args: [account] });
}

/** txAllowList role: 0 None, 1 Enabled, 2 Admin, 3 Manager. Sellers need >= 1 to send L1 txs. */
export async function allowListRole(c: Reader, account: Address): Promise<number> {
  return Number(await c.readContract({ address: TX_ALLOW_LIST, abi: txAllowListAbi, functionName: "readAllowList", args: [account] }));
}

export type RefundEntry = { refundId: bigint; buyer: Address; amountUsdc6: bigint; invoiceId: bigint; reason: number; done: boolean };

/** The newest `limit` refunds, newest first. */
export async function getRefunds(c: Reader, book: Address, limit = 100): Promise<RefundEntry[]> {
  const count = await c.readContract({ address: book, abi: invoiceBookAbi, functionName: "refundCount" });
  const ids: bigint[] = [];
  for (let id = count - 1n; id >= 0n && ids.length < limit; id--) ids.push(id);
  return Promise.all(
    ids.map(async (refundId) => {
      const r = await c.readContract({ address: book, abi: invoiceBookAbi, functionName: "getRefund", args: [refundId] });
      return { refundId, buyer: r.buyer, amountUsdc6: BigInt(r.amountUsdc6), invoiceId: BigInt(r.invoiceId), reason: r.reason, done: r.done };
    }),
  );
}

const EV = {
  InvoiceCreated: getAbiItem({ abi: invoiceBookAbi, name: "InvoiceCreated" }),
  PaymentApplied: getAbiItem({ abi: invoiceBookAbi, name: "PaymentApplied" }),
  RefundQueued: getAbiItem({ abi: invoiceBookAbi, name: "RefundQueued" }),
  InvoiceCancelled: getAbiItem({ abi: invoiceBookAbi, name: "InvoiceCancelled" }),
  Withdrawn: getAbiItem({ abi: invoiceBookAbi, name: "Withdrawn" }),
};
const ev = <N extends keyof typeof EV>(name: N): (typeof EV)[N] => EV[name];

/** All L1 events of one seller, as ledger rows (for the list and the CSV). */
export async function sellerLedger(
  c: Pick<PublicClient, "getBlockNumber" | "getLogs" | "getBlock">,
  book: Address,
  seller: Address,
  fromBlock: bigint,
  chunk: bigint,
): Promise<LedgerRow[]> {
  const scan = { address: book, fromBlock, chunk };
  const created = await scanLogs(c, { ...scan, event: ev("InvoiceCreated"), args: { seller } });
  const ids = new Set(created.map((l) => l.args.invoiceId!));
  const [applied, refunds, cancelled, withdrawn] = await Promise.all([
    scanLogs(c, { ...scan, event: ev("PaymentApplied"), args: { seller } }),
    // RefundQueued and InvoiceCancelled carry no seller topic: fetch and keep this seller's ids.
    scanLogs(c, { ...scan, event: ev("RefundQueued") }),
    scanLogs(c, { ...scan, event: ev("InvoiceCancelled") }),
    scanLogs(c, { ...scan, event: ev("Withdrawn"), args: { seller } }),
  ]);
  const p = (l: { blockNumber: bigint | null; logIndex: number | null; transactionHash: `0x${string}` | null }) => ({
    blockNumber: l.blockNumber!,
    logIndex: l.logIndex!,
    transactionHash: l.transactionHash!,
  });
  const input = {
    created: created.map((l) => ({ ...p(l), invoiceId: l.args.invoiceId!, amountUsdc6: l.args.amountUsdc6!, ref: l.args.ref! })),
    applied: applied.map((l) => ({ ...p(l), invoiceId: l.args.invoiceId!, buyer: l.args.buyer!, appliedUsdc6: l.args.appliedUsdc6!, paidUsdc6: l.args.paidUsdc6!, status: l.args.status! })),
    refunds: refunds
      .filter((l) => ids.has(l.args.invoiceId!))
      .map((l) => ({ ...p(l), invoiceId: l.args.invoiceId!, buyer: l.args.buyer!, amountUsdc6: l.args.amountUsdc6!, reason: l.args.reason! })),
    cancelled: cancelled.filter((l) => ids.has(l.args.invoiceId!)).map((l) => ({ ...p(l), invoiceId: l.args.invoiceId! })),
    withdrawn: withdrawn.map((l) => ({ ...p(l), amountUsdc6: l.args.amountUsdc6! })),
  };
  const blocks = new Set<bigint>([...created, ...applied, ...refunds, ...cancelled, ...withdrawn].map((l) => l.blockNumber!));
  const timestamps = new Map<bigint, bigint>();
  await Promise.all([...blocks].map(async (n) => timestamps.set(n, (await c.getBlock({ blockNumber: n })).timestamp)));
  return buildLedger(input, timestamps);
}

/** subnet-evm nativeMinter event; topic 0x400cd392… checked against live L1 logs (2026-12-04). */
const nativeCoinMinted = parseAbiItem("event NativeCoinMinted(address indexed sender, address indexed recipient, uint256 amount)");
const DEAD: Address = "0x000000000000000000000000000000000000dEaD";
/** Where the L1 burnt fees before the rewardManager sent them to the treasury. */
const FEE_BURN: Address = "0x0100000000000000000000000000000000000000";

export type Backing = {
  /** UlakGateway on C-Chain: paid + collateral - released. */
  lockedUsdc6: bigint;
  paidUsdc6: bigint;
  collateralUsdc6: bigint;
  /** UlakMinter.totalMintedUsdc6 on the L1. */
  mintedUsdc6: bigint;
  /** Spendable L1 supply: genesis alloc + nativeMinter mints - balance(0x…dEaD) - balance(0x0100…0). */
  supplyWei: bigint;
};

/** One-way bridge proof: USDC locked on C-Chain vs native supply on the L1 (same formula as deploy.sh ow-collateral). */
export async function getBacking(
  fuji: Reader,
  l1: Reader & Pick<PublicClient, "getBlockNumber" | "getLogs" | "getBalance">,
  a: { gateway: Address; minter: Address },
  chunk: bigint,
): Promise<Backing> {
  const g = (functionName: "totalLockedUsdc6" | "totalPaidUsdc6" | "collateralUsdc6") =>
    fuji.readContract({ address: a.gateway, abi: ulakGatewayAbi, functionName });
  const [lockedUsdc6, paidUsdc6, collateralUsdc6, mintedUsdc6, mints, dead, burnt] = await Promise.all([
    g("totalLockedUsdc6"),
    g("totalPaidUsdc6"),
    g("collateralUsdc6"),
    l1.readContract({ address: a.minter, abi: ulakMinterAbi, functionName: "totalMintedUsdc6" }),
    scanLogs(l1, { address: NATIVE_MINTER, event: nativeCoinMinted, fromBlock: 0n, chunk }),
    l1.getBalance({ address: DEAD }),
    l1.getBalance({ address: FEE_BURN }),
  ]);
  const minted = mints.reduce((sum, l) => sum + (l.args.amount ?? 0n), 0n);
  return { lockedUsdc6, paidUsdc6, collateralUsdc6, mintedUsdc6, supplyWei: L1_GENESIS_ALLOC_WEI + minted - dead - burnt };
}
