#!/usr/bin/env node
// Read-only chain invariants of the live one-way bridge (son_rotus Phase 0 / Phase 6 gate 4).
//   node e2e/scripts/invariants.mjs            # through the live proxy http://127.0.0.1:8646
// 1. paid on C-Chain (UlakGateway.totalPaidUsdc6) == minted on the L1 (UlakMinter.totalMintedUsdc6)
// 2. UlakGateway USDC balance == totalLockedUsdc6, and locked × 1e12 >= spendable L1 supply
//    (genesis alloc + nativeMinter mints − balance(0x…dEaD) − balance(0x0100…0), as deploy.sh ow-collateral)
// 3. InvoiceBook balance == Σ sellerBalanceUsdc6 × 1e12 + Σ pending refunds × 1e12
// Prints JSON; exit 1 if an invariant fails. Sends nothing.
import { createPublicClient, http, parseAbi, parseAbiItem } from "viem";

const L1 = process.env.INV_L1_RPC ?? "http://127.0.0.1:8646/l1";
const FUJI = process.env.INV_FUJI_RPC ?? "http://127.0.0.1:8646/fuji";
const GATEWAY = "0x16A5dB1BAF6Bf30e6B242Bef6E4F35C5C11cEA74";
const MINTER = "0x80c3f22d43D517b4F69753E65fc0D054672EbBE2";
const BOOK = "0xBfC7f59bc16d70E5E964d3Bfba8AAa20D8099092";
const USDC = "0x5425890298aed601595a70AB815c96711a31Bc65";
const NATIVE_MINTER = "0x0200000000000000000000000000000000000001";
const DEAD = "0x000000000000000000000000000000000000dEaD";
const BURN = "0x0100000000000000000000000000000000000000";
const L1_BLOCKCHAIN_ID = "Aa4ibAsZfzrEXtDa13xEYiF7PA4iAZd5ARb16jrjixTxGvjBk";
const SCALE = 10n ** 12n;

const l1 = createPublicClient({ transport: http(L1, { batch: false }) });
const fuji = createPublicClient({ transport: http(FUJI, { batch: false }) });
const abi = parseAbi([
  "function totalPaidUsdc6() view returns (uint256)",
  "function totalLockedUsdc6() view returns (uint256)",
  "function collateralUsdc6() view returns (uint256)",
  "function totalMintedUsdc6() view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "function sellerBalanceUsdc6(address) view returns (uint256)",
  "function refundCount() view returns (uint256)",
  "function getRefund(uint256) view returns ((address buyer, uint96 amountUsdc6, uint64 invoiceId, uint8 reason, bool done))",
]);
const call = (c, address, functionName, args = []) => c.readContract({ address, abi, functionName, args });

async function genesisAlloc() {
  const res = await fetch("https://api.avax-test.network/ext/bc/P", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "platform.getTx", params: { txID: L1_BLOCKCHAIN_ID, encoding: "json" } }),
  });
  const g = JSON.parse(Buffer.from((await res.json()).result.tx.unsignedTx.genesisData, "base64").toString());
  return Object.values(g.alloc).reduce((s, v) => s + BigInt(v.balance ?? "0x0"), 0n);
}

const out = { at: new Date().toISOString() };
const head = await l1.getBlockNumber();
out.l1Head = head;
out.fujiHead = await fuji.getBlockNumber();

// 1
out.paid = await call(fuji, GATEWAY, "totalPaidUsdc6");
out.minted = await call(l1, MINTER, "totalMintedUsdc6");
// 2
out.locked = await call(fuji, GATEWAY, "totalLockedUsdc6");
out.collateral = await call(fuji, GATEWAY, "collateralUsdc6");
out.gatewayUsdc = await call(fuji, USDC, "balanceOf", [GATEWAY]);
out.genesis = await genesisAlloc();
const mintLogs = await l1.getLogs({ address: NATIVE_MINTER, event: parseAbiItem("event NativeCoinMinted(address indexed sender, address indexed recipient, uint256 amount)"), fromBlock: 0n, toBlock: head });
out.nativeMints = mintLogs.reduce((s, l) => s + l.args.amount, 0n);
out.dead = await l1.getBalance({ address: DEAD });
out.burnt = await l1.getBalance({ address: BURN });
out.supply = out.genesis + out.nativeMints - out.dead - out.burnt;
// 3
out.bookBalance = await l1.getBalance({ address: BOOK });
const created = await l1.getLogs({ address: BOOK, event: parseAbiItem("event InvoiceCreated(uint256 indexed invoiceId, address indexed seller, uint256 amountUsdc6, bytes32 ref)"), fromBlock: 0n, toBlock: head });
const applied = await l1.getLogs({ address: BOOK, event: parseAbiItem("event PaymentApplied(uint256 indexed invoiceId, address indexed buyer, address indexed seller, uint256 appliedUsdc6, uint256 paidUsdc6, uint8 status)"), fromBlock: 0n, toBlock: head });
const sellers = [...new Set([...created, ...applied].map((l) => l.args.seller.toLowerCase()))];
out.invoices = created.length;
out.sellerCredit = 0n;
for (const s of sellers) out.sellerCredit += await call(l1, BOOK, "sellerBalanceUsdc6", [s]);
const n = await call(l1, BOOK, "refundCount");
out.refunds = n;
out.pendingRefunds = 0n;
for (let i = 0n; i < n; i++) {
  const r = await call(l1, BOOK, "getRefund", [i]);
  if (!r.done) out.pendingRefunds += r.amountUsdc6;
}

const checks = {
  paidEqualsMinted: out.paid === out.minted,
  gatewayUsdcEqualsLocked: out.gatewayUsdc === out.locked,
  lockedBacksSupply: out.locked * SCALE >= out.supply,
  bookSolvent: out.bookBalance === (out.sellerCredit + out.pendingRefunds) * SCALE,
};
out.checks = checks;
console.log(JSON.stringify(out, (_, v) => (typeof v === "bigint" ? v.toString() : v), 2));
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
