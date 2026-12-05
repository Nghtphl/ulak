// son_rotus Phase 4 (docs/audit/INNOVATION.md): U1 titles, U2 share card, U3 print, U4 404, U5 skip link, P1 delivery time.
import { expect } from "@playwright/test";
import { test, installWallet } from "../fixtures";

const VIEWER = "0x403a44a2b0c8f0c4e1d0f8f6f3b3e3d3b64239da";
const INVOICE_1_PAYMENT = "0x5066af0fffcd94a3f6324f3739d55e1a6a970d53e470213a0a1a60ca2008b052";

test("U1: pages have their own titles, the pay page names the invoice", async ({ page }) => {
  await page.goto("/pay/7");
  await expect(page).toHaveTitle("Pay invoice #7 · Ulak");
  await page.goto("/pay/not-a-number");
  await expect(page).toHaveTitle("Pay an invoice · Ulak");
  await page.goto("/seller");
  await expect(page).toHaveTitle("Your invoices · Ulak");
});

test("U2: the share card is a real PNG and the head points at it", async ({ page, request }) => {
  await page.goto("/");
  const og = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(og).toContain("/opengraph-image");
  const res = await request.get(new URL(og!).pathname + new URL(og!).search);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toBe("image/png");
});

test("U4: an unknown URL gets a styled 404 with a way home", async ({ page }) => {
  const res = await page.goto("/no-such-page");
  expect(res?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: "This page does not exist" })).toBeVisible();
  await expect(page.getByRole("link", { name: /home page/ })).toBeVisible();
});

test("U5: the skip link is the first Tab stop and moves focus to the content", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.locator("main#main")).toBeFocused();
});

test("U3: printing hides navigation and buttons but keeps the receipt", async ({ page }) => {
  await installWallet(page, { address: VIEWER });
  await page.goto(`/pay/1?tx=${INVOICE_1_PAYMENT}`);
  await expect(page.getByRole("heading", { level: 1, name: "Invoice #1" })).toBeVisible({ timeout: 45_000 });
  await page.emulateMedia({ media: "print" });
  await expect(page.locator("header.site")).toBeHidden();
  await expect(page.locator("footer.site-foot")).toBeHidden();
  await expect(page.getByRole("heading", { level: 1, name: "Invoice #1" })).toBeVisible();
});

test("P1: a recorded payment shows its delivery time from block timestamps", async ({ page }) => {
  await installWallet(page, { address: VIEWER });
  await page.goto(`/pay/1?tx=${INVOICE_1_PAYMENT}`);
  await expect(page.getByText(/Delivered in (\d+ seconds?|within the same second), from the Fuji block/)).toBeVisible({ timeout: 60_000 });
});
