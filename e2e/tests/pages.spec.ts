// Every page in its main real-data state (replay proxy, live chain data): screenshot baseline,
// axe (WCAG 2.2 A/AA), role scan of interactive elements, console errors.
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import path from "node:path";
import { test, expect, installWallet } from "../fixtures";

const DEMO_L1_TX = "0x84ed5f1e5e7b8641a90777f97613db3e24e5089bae9933ca3f8a90928e2b2524";
const VIEWER = "0x000000000000000000000000000000000000b0b0";

export const PAGES: { name: string; path: string; ready: RegExp }[] = [
  { name: "home", path: "/", ready: /USDC/ },
  { name: "seller", path: "/seller", ready: /seller|invoice/i },
  { name: "ops", path: "/ops", ready: /operator|ops/i },
  { name: "l1tx-lookup", path: "/l1/tx", ready: /transaction/i },
  { name: "l1tx-demo", path: `/l1/tx/${DEMO_L1_TX}`, ready: /PaymentApplied|Paid|payment/i },
  { name: "pay-1-paid", path: "/pay/1", ready: /Paid/ },
  { name: "pay-4-unknown", path: "/pay/4", ready: /not found|no invoice|unknown|does not exist/i },
  { name: "pay-abc", path: "/pay/abc", ready: /invoice/i },
  { name: "not-found", path: "/nope", ready: /does not exist/i },
];

const outDir = process.env.SCAN_OUT ?? path.join(import.meta.dirname, "..", "scan-out");
fs.mkdirSync(outDir, { recursive: true });

for (const width of [390, 1440]) {
  for (const p of PAGES) {
    test(`page ${p.name} @${width} @matrix`, async ({ page }, info) => {
      const errors: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await installWallet(page, { address: VIEWER });
      await page.goto(p.path);
      await expect(page.locator("main, body").first()).toContainText(p.ready, { timeout: 45_000 });
      await page.waitForLoadState("networkidle");
      await page.evaluate(() => document.fonts.ready);
      // Role scan
      const elements = await page.evaluate(() => {
        const sel = "a[href], button, input, select, textarea, [role=button], [role=link], [role=checkbox], [role=dialog], [tabindex]:not([tabindex='-1']), details > summary";
        return [...document.querySelectorAll<HTMLElement>(sel)].map((el) => {
          const r = el.getBoundingClientRect();
          return {
            tag: el.tagName.toLowerCase(),
            role: el.getAttribute("role") ?? "",
            name: (el.getAttribute("aria-label") ?? el.innerText ?? (el as HTMLInputElement).value ?? "").trim().replace(/\s+/g, " ").slice(0, 80),
            href: el.getAttribute("href") ?? "",
            target: el.getAttribute("target") ?? "",
            rel: el.getAttribute("rel") ?? "",
            disabled: (el as HTMLButtonElement).disabled ?? false,
            w: Math.round(r.width),
            h: Math.round(r.height),
            visible: r.width > 0 && r.height > 0,
          };
        });
      });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      const meta = await page.evaluate(() => ({
        title: document.title,
        description: document.querySelector('meta[name="description"]')?.getAttribute("content") ?? null,
        ogTitle: document.querySelector('meta[property="og:title"]')?.getAttribute("content") ?? null,
        ogImage: document.querySelector('meta[property="og:image"]')?.getAttribute("content") ?? null,
        twitter: document.querySelector('meta[name="twitter:card"]')?.getAttribute("content") ?? null,
        themeColor: document.querySelector('meta[name="theme-color"]')?.getAttribute("content") ?? null,
        icon: document.querySelector('link[rel~="icon"]')?.getAttribute("href") ?? null,
        h1: [...document.querySelectorAll("h1")].map((h) => h.textContent?.trim()),
        headings: [...document.querySelectorAll("h1,h2,h3,h4")].map((h) => `${h.tagName}:${h.textContent?.trim().slice(0, 50)}`),
        landmarks: [...document.querySelectorAll("header,nav,main,footer,[role=banner],[role=main],[role=contentinfo],[role=navigation]")].map((e) => e.tagName.toLowerCase()),
      }));
      fs.writeFileSync(
        path.join(outDir, `${info.project.name}-${p.name}-${width}.json`),
        JSON.stringify({ page: p, width, elements, overflow, meta, errors, axe: axe.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => n.target.join(" ")).slice(0, 8) })) }, null, 2),
      );
      await page.screenshot({ path: path.join(outDir, `${info.project.name}-${p.name}-${width}.png`), fullPage: true, animations: "disabled" });
    });
  }
}
