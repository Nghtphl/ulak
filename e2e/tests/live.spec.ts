// LIVE end-to-end payments with real signatures (son_rotus §6, budget §0). Run alone:
//   E2E_BASE_URL=http://127.0.0.1:3300 npx playwright test tests/live.spec.ts --project live --workers 1
// The app on :3300 uses the live proxy for L1 reads and the real Fuji RPC for /api/pay. The browser's
// Fuji reads (inlined proxy URL) are routed to the live proxy here. Keys come from the environment
// (SONROTUS_*), are used on the Node side only and are never printed.
import fs from "node:fs";
import path from "node:path";
import { createPublicClient, http, parseAbi, type Hex, toHex } from "viem";
import { test, expect, installWallet, accountFromEnv } from "../fixtures";

const LIVE_FUJI = "http://127.0.0.1:8646/fuji";
const LIVE_L1 = "http://127.0.0.1:8646/l1";
const L1_SEND = process.env.L1_RPC_URL!; // real L1, used only by the Node-side wallet to send
const USDC = "0x5425890298aed601595a70AB815c96711a31Bc65" as const;
const GATEWAY = "0x16A5dB1BAF6Bf30e6B242Bef6E4F35C5C11cEA74" as const;
const ledgerFile = path.join(import.meta.dirname, "..", "..", "docs", "audit", "evidence", "live-tx.jsonl");
const log = (what: string, data: Record<string, unknown>) => fs.appendFileSync(ledgerFile, JSON.stringify({ at: new Date().toISOString(), what, ...data }) + "\n");

const seller = accountFromEnv("SONROTUS_SELLER_PRIVATE_KEY")!;
const buyer = accountFromEnv("SONROTUS_BUYER_PRIVATE_KEY")!;
const unverified = accountFromEnv("SONROTUS_UNVERIFIED_BUYER_PRIVATE_KEY")!;
const fuji = createPublicClient({ transport: http(LIVE_FUJI) });
const usdcAbi = parseAbi(["function balanceOf(address) view returns (uint256)", "function name() view returns (string)", "function version() view returns (string)"]);
const gwAbi = parseAbi(["function payNonce(uint256,address,uint256,bytes32) view returns (bytes32)"]);
const bal = (a: Hex) => fuji.readContract({ address: USDC, abi: usdcAbi, functionName: "balanceOf", args: [a] });

/** Builds and signs a real payment authorization the way PayInvoice does, for direct /api/pay calls. */
async function signedPayment(account: typeof buyer, invoiceId: bigint, sellerAddr: Hex, amount: bigint) {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const nonce = await fuji.readContract({ address: GATEWAY, abi: gwAbi, functionName: "payNonce", args: [invoiceId, sellerAddr, amount, salt] });
  const [name, version] = await Promise.all([
    fuji.readContract({ address: USDC, abi: usdcAbi, functionName: "name" }),
    fuji.readContract({ address: USDC, abi: usdcAbi, functionName: "version" }),
  ]);
  const validBefore = BigInt(Math.floor(Date.now() / 1000) + 600);
  const message = { from: account.address, to: GATEWAY, value: amount, validAfter: 0n, validBefore, nonce };
  const signature = await account.signTypedData({
    domain: { name, version, chainId: 43113, verifyingContract: USDC },
    types: { ReceiveWithAuthorization: [ { name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" }, { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" } ] },
    primaryType: "ReceiveWithAuthorization",
    message,
  });
  return { invoiceId: invoiceId.toString(), seller: sellerAddr, salt, from: account.address, value: amount.toString(), validAfter: "0", validBefore: validBefore.toString(), nonce, signature };
}

/** Connects unless the wallet was already reconnected by wagmi on load. */
async function connect(page: import("@playwright/test").Page) {
  const disconnect = page.getByRole("button", { name: "Disconnect" }).first();
  const connectBtn = page.getByRole("button", { name: /^Connect/ }).first();
  await expect(disconnect.or(connectBtn)).toBeVisible({ timeout: 60_000 });
  if (!(await disconnect.isVisible())) await connectBtn.click({ timeout: 10_000 }).catch(() => undefined);
  await expect(disconnect).toBeVisible({ timeout: 60_000 });
}

test.describe.configure({ mode: "serial" });
let invoiceId = 0n;

test.beforeEach(async ({ page }) => {
  await page.route("http://127.0.0.1:8645/fuji", (r) => r.continue({ url: LIVE_FUJI }));
  await page.route("http://127.0.0.1:8645/l1", (r) => r.continue({ url: LIVE_L1 }));
});

test("seller issues a son_rotus invoice on Ulak L1 @live", async ({ page }) => {
  await installWallet(page, { account: seller, chainId: 362699, rpc: { 43113: LIVE_FUJI, 362699: L1_SEND } });
  await page.goto("/seller");
  await connect(page);
  await expect(page.getByRole("heading", { name: "Issue a new invoice" })).toBeVisible({ timeout: 60_000 });
  await page.getByLabel("Amount").fill("0.10");
  await page.getByLabel("Your invoice number").fill("son_rotus test");
  await page.getByRole("button", { name: "Create invoice" }).click();
  const printed = page.locator(".printed");
  await expect(printed).toContainText(/Invoice #\d+/, { timeout: 120_000 });
  invoiceId = BigInt((await printed.textContent())!.match(/Invoice #(\d+)/)![1]);
  const txHref = await printed.locator('a[href^="/l1/tx/"]').first().getAttribute("href");
  log("createInvoice", { invoiceId: invoiceId.toString(), l1Tx: txHref!.split("/").pop() });
  await page.screenshot({ path: path.join(import.meta.dirname, "..", "scan-out", "live-1-created.png"), fullPage: true });
});

test("unverified buyer is refused before any USDC moves @live", async ({ page, request }) => {
  expect(invoiceId).toBeGreaterThan(0n);
  const before = await bal(unverified.address);
  await installWallet(page, { account: unverified });
  await page.goto(`/pay/${invoiceId}`);
  await connect(page);
  await expect(page.getByText("This wallet is not KYC-verified on Ulak.")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: /Sign & pay/ })).toBeDisabled();
  // Directly at the API, with a real signature: must be refused.
  const body = await signedPayment(unverified, invoiceId, seller.address, 10_000n);
  const res = await request.post("/api/pay", { data: body });
  const json = await res.json();
  log("unverifiedBuyerApi", { status: res.status(), body: json });
  expect(res.status()).toBeGreaterThanOrEqual(400);
  expect(JSON.stringify(json)).toMatch(/verif/i);
  await page.waitForTimeout(5_000);
  expect(await bal(unverified.address)).toBe(before);
});

test("partial payment, resumed after reload with ?tx=, then overpay refused, then the rest @live", async ({ page, request }) => {
  expect(invoiceId).toBeGreaterThan(0n);
  const before = await bal(buyer.address);
  await installWallet(page, { account: buyer });
  await page.goto(`/pay/${invoiceId}`);
  await connect(page);
  await page.getByLabel("Amount to pay").fill("0.04");
  await page.getByRole("button", { name: /Sign & pay 0.04 USDC/ }).click();
  await expect(page).toHaveURL(/[?&]tx=0x[0-9a-f]{64}/, { timeout: 90_000 });
  const fujiTx1 = new URL(page.url()).searchParams.get("tx");
  log("pay partial 0.04", { invoiceId: invoiceId.toString(), fujiTx: fujiTx1 });
  // Reload mid-journey: the journey must resume from ?tx=.
  await page.reload();
  await expect(page.getByRole("button", { name: /Pay the remaining 0.06 USDC/ })).toBeVisible({ timeout: 180_000 });
  const l1Links1 = await page.locator('a[href^="/l1/tx/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  log("partial delivered", { l1Links: l1Links1 });
  await page.screenshot({ path: path.join(import.meta.dirname, "..", "scan-out", "live-2-partial.png"), fullPage: true });
  expect(before - (await bal(buyer.address))).toBe(40_000n);

  // Overpayment: 0.07 against 0.06 open, directly at the API with a real signature.
  const mid = await bal(buyer.address);
  const over = await signedPayment(buyer, invoiceId, seller.address, 70_000n);
  const res = await request.post("/api/pay", { data: over });
  const json = await res.json();
  log("overpay 0.07 api", { status: res.status(), body: json });
  expect(res.status()).toBeGreaterThanOrEqual(400);
  await page.waitForTimeout(5_000);
  expect(await bal(buyer.address)).toBe(mid);

  // The rest, with the outcome's one-click action.
  await page.getByRole("button", { name: /Pay the remaining 0.06 USDC/ }).click();
  await expect(page).toHaveURL(new RegExp(`tx=(?!${fujiTx1})0x[0-9a-f]{64}`), { timeout: 90_000 });
  const fujiTx2 = new URL(page.url()).searchParams.get("tx");
  log("pay remaining 0.06", { invoiceId: invoiceId.toString(), fujiTx: fujiTx2 });
  await expect(page.locator("main")).toContainText(/paid/i, { timeout: 180_000 });
  // With ?tx= the page shows this payment's receipt (not the closed panel): "Paid in full" + stamp.
  await page.reload();
  await expect(page.getByText("Paid in full")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("status").filter({ hasText: /^Paid$/ })).toBeVisible();
  await page.screenshot({ path: path.join(import.meta.dirname, "..", "scan-out", "live-3-paid.png"), fullPage: true });
  expect(before - (await bal(buyer.address))).toBe(100_000n);
});

test("seller withdraws on Ulak L1 @live", async ({ page }) => {
  await installWallet(page, { account: seller, chainId: 362699, rpc: { 43113: LIVE_FUJI, 362699: L1_SEND } });
  await page.goto("/seller");
  await connect(page);
  const w = page.getByRole("button", { name: /Withdraw 0.10 USDC/ });
  await expect(w).toBeEnabled({ timeout: 90_000 });
  await w.click();
  await expect(page.getByText("Paid out on Ulak L1.")).toBeVisible({ timeout: 120_000 });
  const links = await page.locator('a[href^="/l1/tx/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  log("withdraw", { l1Links: links });
  await page.screenshot({ path: path.join(import.meta.dirname, "..", "scan-out", "live-4-withdrawn.png"), fullPage: true });
});
