// Focus after the pay panel is replaced (son_rotus F-015). Needs state no live invoice has: an Open
// invoice, a KYC-verified buyer with Fuji USDC. Run against a build that reads local anvil forks:
//   anvil --port 8546 --fork-url http://127.0.0.1:8645/fuji; anvil --port 8547 --fork-url http://127.0.0.1:8645/l1
//   (impersonate the KycGate owner: setVerified(BUYER); the seller of invoice 1: createInvoice(100000, ref);
//    UlakGateway on Fuji: USDC.transfer(BUYER, 50000))
//   NEXT_PUBLIC_FUJI_RPC_URL=http://127.0.0.1:8546 NEXT_PUBLIC_L1_RPC_URL=http://127.0.0.1:8547 next build && next start
//   E2E_BASE_URL=<that server> FORK_INVOICE=4 npx playwright test --project fork
import { test, expect, installWallet } from "../fixtures";

const BUYER = "0x000000000000000000000000000000000000b0b1";
const ID = process.env.FORK_INVOICE ?? "4";

async function ready(page: import("@playwright/test").Page) {
  await page.goto(`/pay/${ID}`);
  await expect(page.getByRole("heading", { level: 1, name: `Invoice #${ID}` })).toBeVisible({ timeout: 45_000 });
  const connect = page.getByRole("button", { name: "Connect wallet" });
  if (await connect.isVisible().catch(() => false)) await connect.click();
  await page.getByLabel("Amount to pay").fill("0.02");
  const sign = page.getByRole("button", { name: /^Sign & pay/ });
  await expect(sign).toBeEnabled({ timeout: 30_000 });
  return sign;
}

test("F-015: after Sign & pay, focus moves to the receipt; after Retry, back to the pay panel @fork", async ({ page }) => {
  // Address-only wallet: the signature request fails (4100), so the receipt shows the failed state.
  await installWallet(page, { address: BUYER });
  const sign = await ready(page);
  await sign.click();
  await expect(page.getByRole("heading", { name: "Payment receipt" })).toBeFocused();
  await page.getByRole("button", { name: /try again|retry/i }).click();
  await expect(page.getByRole("heading", { name: "Pay with USDC" })).toBeFocused();
});

test("F-015: a rejected signature returns focus to the pay panel @fork", async ({ page }) => {
  await installWallet(page, { address: BUYER, behavior: { rejectSign: true } });
  const sign = await ready(page);
  await sign.click();
  await expect(page.getByText(/You cancelled the signature/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pay with USDC" })).toBeFocused();
});

test("F-015: signing again from a failed receipt keeps focus on the receipt @fork", async ({ page }) => {
  await installWallet(page, { address: BUYER });
  const sign = await ready(page);
  await sign.click();
  const receipt = page.getByRole("heading", { name: "Payment receipt" });
  await expect(receipt).toBeFocused();
  // In the failed state the pay panel is shown again under the receipt.
  await page.getByRole("button", { name: /^Sign & pay/ }).click();
  await expect(receipt).toBeFocused();
});
