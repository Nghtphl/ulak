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

for (const path of ["/seller", "/ops"]) {
  test(`F-002: ${path} with a wallet extension hydrates cleanly and offers one connect button`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    // Like MetaMask: window.ethereum plus an EIP-6963 announcement, not yet authorized for the site.
    await installWallet(page, { address: VIEWER, behavior: {} });
    await page.addInitScript(() => {
      const eth = (window as unknown as { ethereum: { request: (a: { method: string }) => Promise<unknown> } }).ethereum;
      const orig = eth.request;
      eth.request = (a) => (a.method === "eth_accounts" ? Promise.resolve([]) : orig(a));
    });
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expect(page.getByRole("button", { name: /^Connect/ })).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Connect wallet" })).toBeVisible();
    expect(errors.filter((e) => /418|hydrat/i.test(e))).toEqual([]);
    await page.getByRole("button", { name: "Connect wallet" }).click();
    await expect(page.getByRole("button", { name: "Disconnect" }).first()).toBeVisible();
  });
}

test("F-002: with two wallet extensions the button offers both by name", async ({ page }) => {
  await installWallet(page, { address: VIEWER });
  await page.addInitScript(() => {
    const provider = (window as unknown as { ethereum: unknown }).ethereum;
    const eth = provider as { request: (a: { method: string }) => Promise<unknown> };
    const orig = eth.request;
    eth.request = (a) => (a.method === "eth_accounts" ? Promise.resolve([]) : orig(a));
    const info = { uuid: "5e3c2b7a-0000-4000-8000-0000000000bb", name: "Core", icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>", rdns: "app.core.extension" };
    const announce = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail: Object.freeze({ info, provider }) }));
    window.addEventListener("eip6963:requestProvider", announce);
    announce();
  });
  await page.goto("/seller");
  await page.getByRole("button", { name: "Connect wallet" }).click();
  const group = page.getByRole("group", { name: "Choose a wallet" });
  await expect(group.getByRole("button", { name: "MetaMask" })).toBeFocused();
  await group.getByRole("button", { name: "Core" }).click();
  await expect(page.getByRole("button", { name: "Disconnect" }).first()).toBeVisible();
});

test("F-005: a ?tx= that never mines does not hide the pay panel for good", async ({ page }) => {
  await installWallet(page, { address: VIEWER });
  await page.clock.install();
  await page.goto(`/pay/2?tx=0x${"11".repeat(32)}`);
  await expect(page.getByRole("heading", { level: 1, name: "Invoice #2" })).toBeVisible({ timeout: 45_000 });
  await page.waitForLoadState("networkidle");
  await page.clock.fastForward(3 * 60_000);
  const out = page.getByRole("button", { name: "This is not my payment: start over" });
  // let the 5 s poll-interval tick run after the jump (the page may still be settling)
  for (let i = 0; i < 20 && !(await out.isVisible()); i++) { await page.clock.runFor(6_000); await page.waitForTimeout(250); }
  await expect(out).toBeVisible();
  await out.click();
  // The receipt is gone and the page is back to the invoice itself (invoice 2 is paid, so the closed panel).
  await expect(page.getByRole("region", { name: "Payment receipt" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Invoice closed" })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("ulak:pay:2"))).toBeNull();
  expect(page.url()).not.toContain("tx=");
});

test("UM-1: /l1/tx/<hash> does not scroll sideways at 320 px (WCAG 1.4.10)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(`/l1/tx/0x84ed5f1e5e7b8641a90777f97613db3e24e5089bae9933ca3f8a90928e2b2524`);
  await expect(page.getByText(/PaymentApplied|Success/).first()).toBeVisible({ timeout: 45_000 });
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(0);
});

// ── Focus and target size (son_rotus UM-4, UM-5, UM-10, UM-11) ──────────────────────────────────

test("UM-4: 'Try another invoice' lands in the invoice field", async ({ page }) => {
  await page.goto("/pay/abc");
  await page.getByRole("link", { name: "Try another invoice" }).click();
  await expect(page).toHaveURL(/\/#pay$/);
  await expect(page.locator("#inv-input")).toBeFocused();
});

test("UM-4: the header's 'Pay an invoice' from another page lands in the invoice field", async ({ page }) => {
  await page.goto("/l1/tx");
  await page.locator("header").getByRole("link", { name: "Pay an invoice" }).click();
  await expect(page).toHaveURL(/\/#pay$/);
  await expect(page.locator("#inv-input")).toBeFocused();
});

test("UM-4: a typed /#pay URL opens the field without taking focus", async ({ page }) => {
  await page.goto("/#pay");
  await expect(page.locator("#inv-input")).toBeVisible();
  await expect(page.locator("#inv-input")).not.toBeFocused();
});

test("UM-4: Connect moves focus to Disconnect, Disconnect back to Connect", async ({ page }) => {
  await installWallet(page, { address: VIEWER, behavior: {} });
  await page.addInitScript(() => {
    const eth = (window as unknown as { ethereum: { request: (a: { method: string }) => Promise<unknown> } }).ethereum;
    const orig = eth.request;
    eth.request = (a) => (a.method === "eth_accounts" ? Promise.resolve([]) : orig(a));
  });
  await page.goto("/seller");
  await page.getByRole("button", { name: "Connect wallet" }).first().click();
  await expect(page.getByRole("button", { name: "Disconnect" }).first()).toBeFocused();
  await page.getByRole("button", { name: "Disconnect" }).first().click();
  await expect(page.getByRole("button", { name: "Connect wallet" }).first()).toBeFocused();
});

test("UM-5: the hero 'Pay an invoice' is a button that Space opens", async ({ page }) => {
  await page.goto("/");
  const hero = page.locator("main").getByRole("button", { name: "Pay an invoice" });
  await expect(hero).toHaveAttribute("aria-expanded", "false");
  await hero.focus();
  await page.keyboard.press("Space");
  await expect(hero).toHaveAttribute("aria-expanded", "true");
  await expect(page.locator("#inv-input")).toBeFocused();
});

test("UM-10: in forced colors only the current page's nav link is underlined", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/seller");
  const nav = page.locator("header nav");
  const color = (name: string) => nav.getByRole("link", { name }).evaluate((el) => getComputedStyle(el).borderBottomColor);
  const current = await color("Seller");
  const other = await color("How it works");
  // The system Canvas color, as the browser resolves it in this mode.
  const canvas = await page.evaluate(() => {
    const d = document.body.appendChild(document.createElement("div"));
    d.style.color = "Canvas";
    const c = getComputedStyle(d).color;
    d.remove();
    return c;
  });
  expect(other).not.toBe(current);
  expect(other).toBe(canvas);
});

test("UM-11: Connect wallet, the only action on /seller without a wallet, is at least 44 px tall", async ({ page }) => {
  await page.goto("/seller");
  const box = await page.getByRole("button", { name: "Connect wallet" }).first().boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);
});
