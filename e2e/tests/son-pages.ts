// Shared page list and DOM checks for the son_rotus UI matrix specs (matrix, prefs, a11y-keyboard,
// links). Not a spec file: Playwright does not collect it.
import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, installWallet } from "../fixtures";

export const DEMO_L1_TX = "0x84ed5f1e5e7b8641a90777f97613db3e24e5089bae9933ca3f8a90928e2b2524";
export const VIEWER = "0x000000000000000000000000000000000000b0b0";
const NOT_VALID = /This is not a valid invoice number/;
const NO_INVOICE = /There is no invoice with this number/;

/** Every page in its main real-data state. `ready` matches the final state only (not the spinner). */
// The test wallet answers eth_accounts, like an extension that already authorised the site, so wagmi
// reconnects on /seller and /ops: their main state is "connected, no role". The "-nowallet" rows
// are a visitor without any extension.
export const SON_PAGES: { name: string; path: string; ready: RegExp; wallet?: boolean }[] = [
  { name: "home", path: "/", ready: /Read live on Ulak L1, block #\d+/ },
  { name: "seller", path: "/seller", ready: /Not allowlisted/ },
  { name: "seller-nowallet", path: "/seller", ready: /Connect your wallet \(top right\)/, wallet: false },
  { name: "ops", path: "/ops", ready: /not an InvoiceBook operator/ },
  { name: "ops-nowallet", path: "/ops", ready: /Connect an operator wallet/, wallet: false },
  { name: "l1tx-lookup", path: "/l1/tx", ready: /Ulak L1 transactions/ },
  { name: "l1tx-demo", path: `/l1/tx/${DEMO_L1_TX}`, ready: /Events \(\d+\)/ },
  { name: "pay-1", path: "/pay/1", ready: /This invoice is paid/ },
  // pay/4 was created today; the replay proxy cached an eth_call at "latest" from before it existed,
  // so the app under test may show "no invoice" (harness staleness, not a product defect).
  { name: "pay-4", path: "/pay/4", ready: /This invoice is paid|There is no invoice with this number/ },
  { name: "pay-99", path: "/pay/99", ready: NO_INVOICE },
  { name: "pay-abc", path: "/pay/abc", ready: NOT_VALID },
  { name: "pay-0", path: "/pay/0", ready: NO_INVOICE },
  { name: "pay-neg1", path: "/pay/-1", ready: NOT_VALID },
  { name: "pay-2pow256", path: "/pay/115792089237316195423570985008687907853269984665640564039457584007913129639936", ready: NOT_VALID },
  { name: "nope", path: "/nope", ready: /This page could not be found/ },
];

export const OUT = path.join(import.meta.dirname, "..", "scan-out");
/** Output subfolder per build under test: SON_BUILD=3500 writes scan-out/<sub>-3500. */
export function outDir(sub: string) {
  const d = path.join(OUT, `${sub}-${process.env.SON_BUILD ?? "3100"}`);
  fs.mkdirSync(d, { recursive: true });
  return d;
}

/** Collects console errors, page errors and /api/l1 429s (harness load, not a product defect). */
export function watch(page: Page) {
  const errors: string[] = [];
  const api429: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(`console: ${m.text().slice(0, 300)}`));
  page.on("pageerror", (e) => errors.push(`pageerror: ${String(e).slice(0, 300)}`));
  page.on("response", (r) => {
    if (r.status() === 429 && r.url().includes("/api/l1")) api429.push(r.url());
  });
  return { errors, api429 };
}

export async function openReady(page: Page, p: { path: string; ready: RegExp; wallet?: boolean }) {
  if (p.wallet !== false) await installWallet(page, { address: VIEWER });
  await page.goto(p.path);
  await expect(page.locator("body")).toContainText(p.ready, { timeout: 45_000 });
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  // the reserves strip on /pay and /seller fills after the invoice; wait for it if present
  await page
    .waitForFunction(() => ![...document.querySelectorAll(".strip .num")].some((b) => b.textContent === "—"), null, { timeout: 15_000 })
    .catch(() => {});
}

/** Horizontal overflow and the elements that stick out past the viewport. */
export async function overflowReport(page: Page) {
  return page.evaluate(() => {
    const de = document.documentElement;
    const vw = de.clientWidth;
    const cs = (e: Element) => getComputedStyle(e);
    const offenders: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("body *")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right > vw + 1 || r.left < -1) {
        // skip children whose ancestor already overflows or is a scroll container
        let p = el.parentElement;
        let skip = false;
        while (p && p !== document.body) {
          const s = cs(p);
          if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) {
            const pr = p.getBoundingClientRect();
            if (pr.right <= vw + 1) skip = true;
          }
          p = p.parentElement;
        }
        if (skip) continue;
        offenders.push(`${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}${el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).join(".") : ""} [${Math.round(r.left)}..${Math.round(r.right)}] "${(el.innerText ?? "").trim().slice(0, 40)}"`);
      }
    }
    return {
      scrollWidth: de.scrollWidth,
      clientWidth: vw,
      overflowPx: de.scrollWidth - vw,
      bodyOverflowX: cs(document.body).overflowX,
      htmlOverflowX: cs(de).overflowX,
      offenders: offenders.slice(0, 15),
    };
  });
}

/** Text clipped by overflow hidden/clip, and text truncated with ellipsis. */
export async function clipReport(page: Page) {
  return page.evaluate(() => {
    const clipped: string[] = [];
    const ellipsis: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("body *")) {
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue; // sr-only
      const s = getComputedStyle(el);
      if (s.visibility === "hidden" || s.display === "none") continue;
      if (s.clip !== "auto" && s.clip !== "" && s.position === "absolute") continue;
      if (!(el.innerText ?? "").trim()) continue;
      const desc = `${el.tagName.toLowerCase()}${typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\s+/).join(".") : ""} "${el.innerText.trim().replace(/\s+/g, " ").slice(0, 60)}"`;
      const hx = el.scrollWidth > el.clientWidth + 1 && /(hidden|clip)/.test(s.overflowX);
      const hy = el.scrollHeight > el.clientHeight + 1 && /(hidden|clip)/.test(s.overflowY);
      if (s.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1) ellipsis.push(`${desc} (${el.scrollWidth}>${el.clientWidth})`);
      else if (hx || hy) clipped.push(`${desc} (${hx ? `w ${el.scrollWidth}>${el.clientWidth}` : ""}${hy ? ` h ${el.scrollHeight}>${el.clientHeight}` : ""})`);
    }
    return { clipped: clipped.slice(0, 20), ellipsis: ellipsis.slice(0, 20) };
  });
}

/** Overlapping text: per-line boxes of visible text nodes (different elements) that intersect > 4 px. */
export async function overlapReport(page: Page) {
  return page.evaluate(() => {
    const boxes: { el: HTMLElement; r: DOMRect }[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const t = walker.currentNode as Text;
      if (!t.textContent?.trim()) continue;
      const el = t.parentElement!;
      const s = getComputedStyle(el);
      if (s.visibility === "hidden" || Number(s.opacity) === 0) continue;
      const range = document.createRange();
      range.selectNodeContents(t);
      for (const r of range.getClientRects()) if (r.width >= 2 && r.height >= 2) boxes.push({ el, r });
    }
    const out = new Set<string>();
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const ox = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const oy = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (ox > 4 && oy > 4) out.add(`"${a.el.innerText.trim().slice(0, 30)}" × "${b.el.innerText.trim().slice(0, 30)}"`);
      }
    return [...out].slice(0, 10);
  });
}
