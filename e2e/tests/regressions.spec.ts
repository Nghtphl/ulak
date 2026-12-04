// Regression tests for son_rotus findings (docs/audit/FINDINGS.md). Real data through the replay proxy.
import { test, expect, installWallet } from "../fixtures";

const VIEWER = "0x000000000000000000000000000000000000b0b0";
// Fuji tx of invoice 1's second payment (README §3.2): it pays invoice 1, not invoice 2.
const INVOICE_1_PAYMENT = "0x5066af0fffcd94a3f6324f3739d55e1a6a970d53e470213a0a1a60ca2008b052";

test("F-001: a ?tx= of another invoice's payment is not shown as this invoice's receipt", async ({ page }) => {
  await installWallet(page, { address: VIEWER });
  await page.goto(`/pay/2?tx=${INVOICE_1_PAYMENT}`);
  await expect(page.getByRole("heading", { level: 1, name: "Invoice #2" })).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText(/pays invoice #1/)).toBeVisible({ timeout: 45_000 });
  await expect(page.getByText(/Invoice #2 is paid/)).toHaveCount(0);
  await expect(page.locator(`a[href*="${INVOICE_1_PAYMENT}"]`)).toHaveCount(0);
  // Not remembered for invoice 2.
  expect(await page.evaluate(() => localStorage.getItem("ulak:pay:2"))).toBeNull();
});
