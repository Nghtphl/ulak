// son_rotus §7 keyboard + focus (chromium only, untagged), at 1440 and 390:
// focus order with accessible names, visible focus indicator (focused vs unfocused computed style),
// focus not obscured, traps, skip link, target size (WCAG 2.5.8 incl. the spacing and inline
// exceptions; primary actions ≥ 44 px), and Enter / Space activation of safe controls.
import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { test, expect } from "../fixtures";
import { SON_PAGES, outDir, watch, openReady } from "./son-pages";

const dir = outDir("kbd");
const save = (name: string, data: unknown) => fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(data, null, 2));
const FOCUSABLE = "a[href], button, input:not([type=hidden]), select, textarea, summary, [tabindex]:not([tabindex='-1'])";

/** Tags every focusable element and records its unfocused look. */
async function tagFocusables(page: Page) {
  return page.evaluate((sel) => {
    const look = (el: Element) => {
      const s = getComputedStyle(el);
      return `${s.outlineStyle}|${s.outlineWidth}|${s.outlineColor}|${s.boxShadow}|${s.borderColor}|${s.backgroundColor}|${s.textDecorationLine}|${s.color}`;
    };
    const els = [...document.querySelectorAll<HTMLElement>(sel)];
    els.forEach((el, i) => {
      el.dataset.kidx = String(i);
      el.dataset.klook = look(el);
    });
    return els.length;
  }, FOCUSABLE);
}

async function tabWalk(page: Page) {
  const order: Record<string, unknown>[] = [];
  let trap = "";
  const seen: string[] = [];
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  for (let i = 0; i < 70; i++) {
    await page.keyboard.press("Tab");
    await page.waitForTimeout(120); // let the skip link's hide/show settle before measuring
    const info = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body || el === document.documentElement) return null;
      const s = getComputedStyle(el);
      const now = `${s.outlineStyle}|${s.outlineWidth}|${s.outlineColor}|${s.boxShadow}|${s.borderColor}|${s.backgroundColor}|${s.textDecorationLine}|${s.color}`;
      const before = el.dataset.klook ?? "";
      const [os, ow] = now.split("|");
      const outline = os !== "none" && parseFloat(ow) > 0;
      const r = el.getBoundingClientRect();
      // focus not obscured (2.4.11): the element's centre is visible and hit-tests to it
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      const hit = document.elementFromPoint(cx, cy);
      const inView = r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
      return {
        kidx: el.dataset.kidx ?? "untagged",
        tag: el.tagName.toLowerCase(),
        href: el.getAttribute("href"),
        indicator: outline ? `outline ${os} ${ow}` : now !== before ? "style change" : "NONE",
        inView,
        obscured: inView && !!hit && hit !== el && !el.contains(hit) && !hit.contains(el) ? `${hit.tagName.toLowerCase()}.${hit.className}` : "",
        rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
      };
    });
    if (!info) {
      if (order.length) break; // walked off the end of the document
      continue;
    }
    const name = await page.locator(":focus").ariaSnapshot().catch(() => "");
    const key = String(info.kidx);
    if (seen.length >= 3 && seen.slice(-3).every((k) => k === key)) {
      trap = `focus stuck on ${key} ${name}`;
      break;
    }
    if (seen.includes(key) && key === seen[0]) break; // wrapped around
    seen.push(key);
    order.push({ ...info, name: name.replace(/\s+/g, " ").slice(0, 100) });
  }
  return { order, trap };
}

/** WCAG 2.5.8 target size with the spacing and inline exceptions. */
async function targetSizes(page: Page) {
  return page.evaluate((sel) => {
    const els = [...document.querySelectorAll<HTMLElement>(sel)].filter((el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden";
    });
    const rects = els.map((el) => el.getBoundingClientRect());
    const distToRect = (x: number, y: number, r: DOMRect) => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
    return els.map((el, i) => {
      const r = rects[i];
      const small = r.width < 24 || r.height < 24;
      // inline: a link inside running text (its block has more text than the link)
      const block = el.closest("p, li, dd, span.why, small");
      const inline = el.tagName === "A" && !!block && (block.textContent ?? "").trim().length > (el.textContent ?? "").trim().length + 3;
      let spacingOk = true;
      if (small) {
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        rects.forEach((o, j) => {
          if (j === i || els[j].contains(el) || el.contains(els[j])) return;
          const oSmall = o.width < 24 || o.height < 24;
          const ocx = o.left + o.width / 2, ocy = o.top + o.height / 2;
          if (distToRect(cx, cy, o) < 12) spacingOk = false;
          if (oSmall && Math.hypot(cx - ocx, cy - ocy) < 24) spacingOk = false;
        });
      }
      const name = (el.getAttribute("aria-label") ?? el.innerText ?? el.getAttribute("placeholder") ?? "").trim().replace(/\s+/g, " ").slice(0, 50);
      return {
        name,
        tag: el.tagName.toLowerCase(),
        cls: typeof el.className === "string" ? el.className : "",
        w: Math.round(r.width),
        h: Math.round(r.height),
        result: !small ? "≥24" : inline ? "inline exception" : spacingOk ? "spacing exception" : "FAIL",
        primary: el.classList.contains("btn-primary"),
        primary44: el.classList.contains("btn-primary") ? r.height >= 44 : null,
        disabled: (el as HTMLButtonElement).disabled ?? false,
        disabledReason: (el as HTMLButtonElement).disabled ? (document.getElementById(el.getAttribute("aria-describedby") ?? "")?.textContent ?? "") : "",
      };
    });
  }, FOCUSABLE);
}

for (const width of [1440, 390]) {
  for (const p of SON_PAGES) {
    test(`kbd ${p.name} w${width}`, async ({ page }) => {
      const w = watch(page);
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await openReady(page, p);
      await tagFocusables(page);
      const sizes = await targetSizes(page);
      const { order, trap } = await tabWalk(page);
      // reverse walk: Shift+Tab from the end returns through the same elements
      let back = 0;
      for (let i = 0; i < order.length + 2; i++) {
        await page.keyboard.press("Shift+Tab");
        back++;
        const at = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.kidx ?? "body");
        if (at === (order[0]?.kidx as string)) break;
      }
      const first = order[0] as { name?: string; href?: string } | undefined;
      const skipLink = !!first && /skip/i.test(first.name ?? "") && (first.href ?? "").startsWith("#");
      const result = { page: p.path, width, skipLink, trap, shiftTabStepsToFirst: back, order, sizes, errors: w.errors };
      save(`kbd-${p.name}-${width}`, result);
      expect.soft(trap, "no keyboard trap").toBe("");
      expect.soft(skipLink, "first Tab stop is a skip link").toBe(true);
      expect.soft(order.filter((o) => o.indicator === "NONE").map((o) => o.name), "visible focus indicator").toEqual([]);
      expect.soft(order.filter((o) => o.obscured).map((o) => `${o.name} under ${o.obscured}`), "focus not obscured").toEqual([]);
      expect.soft(sizes.filter((s) => s.result === "FAIL").map((s) => `${s.name} ${s.w}x${s.h}`), "target size 2.5.8").toEqual([]);
      expect.soft(sizes.filter((s) => s.primary44 === false).map((s) => `${s.name} ${s.h}px`), "primary actions ≥ 44 px").toEqual([]);
    });
  }
}

// ---------- Enter / Space activation of safe controls (1440) ----------
test.describe("activation", () => {
  test.describe.configure({ mode: "serial" });
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  async function focusByName(page: Page, role: "link" | "button" | "textbox", name: string | RegExp) {
    await page.getByRole(role, { name }).first().focus();
  }
  const active = (page: Page) => page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return el ? `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""} "${(el.getAttribute("aria-label") ?? el.innerText ?? "").trim().slice(0, 40)}"` : "none";
  });
  const log: Record<string, unknown>[] = [];
  test.afterAll(() => save("activation", log));

  test("act nav link Enter", async ({ page }) => {
    await openReady(page, SON_PAGES[0]);
    await focusByName(page, "link", "Seller");
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/seller$/);
    log.push({ control: "header Seller link", key: "Enter", ok: true, url: page.url(), focusAfter: await active(page) });
  });

  test("act home Pay an invoice + bad value", async ({ page }) => {
    await openReady(page, SON_PAGES[0]);
    const hero = page.locator("main").getByRole("button", { name: "Pay an invoice" });
    for (const key of ["Space", "Enter"]) {
      await hero.focus();
      await page.keyboard.press(key);
      await page.waitForTimeout(400);
      const input = page.locator("main input").first();
      log.push({ control: "hero Pay an invoice (button, UM-5)", key, formOpen: await input.isVisible(), focusAfter: await active(page) });
    }
    const input = page.locator("main input").first();
    await expect.soft(input, "Space or Enter on the hero button opens the pay form").toBeVisible();
    await input.fill("INV-7");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    const msg = await page.locator("main [aria-live]").allInnerTexts();
    log.push({ control: "pay lookup form", key: "Enter with 'INV-7'", invalid: await input.getAttribute("aria-invalid"), message: msg.join(" ").trim(), url: page.url(), focusAfter: await active(page) });
    expect.soft(await input.getAttribute("aria-invalid")).toBe("true");
    // header "Pay an invoice" on the landing dispatches an event instead of navigating
    await page.locator("header").getByRole("link", { name: "Pay an invoice" }).focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    log.push({ control: "header Pay an invoice on /", key: "Enter", focusAfter: await active(page) });
  });

  test("act l1 lookup bad value", async ({ page }) => {
    await openReady(page, SON_PAGES.find((p) => p.name === "l1tx-lookup")!);
    const input = page.getByRole("textbox").first();
    await input.fill("0x12");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(300);
    log.push({ control: "L1 tx lookup", key: "Enter with '0x12'", invalid: await input.getAttribute("aria-invalid"), message: await page.locator("#tx-error").innerText(), url: page.url(), focusAfter: await active(page) });
    await input.fill("nothex");
    await focusByName(page, "button", "Open transaction");
    await page.keyboard.press("Space");
    await page.waitForTimeout(300);
    log.push({ control: "Open transaction button", key: "Space with 'nothex'", message: await page.locator("#tx-error").innerText(), url: page.url(), focusAfter: await active(page) });
    expect.soft(await page.locator("#tx-error").innerText()).toMatch(/0x/);
  });

  test("act copy buttons", async ({ page }) => {
    for (const [i0, name] of ["l1tx-demo", "pay-1"].entries()) {
      await openReady(page, { ...SON_PAGES.find((p) => p.name === name)!, wallet: i0 === 0 ? undefined : false });
      const buttons = page.getByRole("button", { name: /copy/i });
      const n = await buttons.count();
      for (let i = 0; i < n; i++) {
        for (const key of ["Enter", "Space"]) {
          await page.evaluate(() => navigator.clipboard.writeText(""));
          const b = buttons.nth(i);
          await b.focus();
          await page.keyboard.press(key);
          await page.waitForTimeout(200);
          const clip = await page.evaluate(() => navigator.clipboard.readText());
          const text = await b.innerText();
          log.push({ page: name, control: await b.getAttribute("aria-label"), key, clipboard: clip.slice(0, 80), visibleText: text, focusAfter: await active(page) });
          expect.soft(clip.length, `${name} copy ${i} via ${key}`).toBeGreaterThan(0);
          await page.waitForTimeout(1600);
        }
      }
    }
  });

  test("act try another invoice", async ({ page }) => {
    await openReady(page, SON_PAGES.find((p) => p.name === "pay-abc")!);
    await focusByName(page, "link", "Try another invoice");
    await page.keyboard.press("Enter");
    await page.waitForURL(/\/#pay$/);
    await page.waitForTimeout(500);
    const input = page.locator("main input").first();
    log.push({ control: "Try another invoice", key: "Enter", url: page.url(), formOpen: await input.isVisible(), focusAfter: await active(page) });
    expect.soft(await input.isVisible(), "pay form open after /#pay").toBe(true);
  });

  test("act disconnect and details", async ({ page }) => {
    // Disconnect only clears the local wagmi session of the mock wallet (no transaction).
    await openReady(page, SON_PAGES.find((p) => p.name === "ops")!);
    await focusByName(page, "button", "Disconnect");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(800);
    const body = await page.locator("main").innerText();
    log.push({ control: "Disconnect (/ops)", key: "Enter", connectShown: /Connect/.test(await page.locator("header").innerText()), main: body.slice(0, 120), focusAfter: await active(page) });
    // any <details> on the pages in their main state
    const summaries: string[] = [];
    for (const p of SON_PAGES) {
      await page.goto(p.path);
      await page.waitForLoadState("networkidle").catch(() => {});
      await page.waitForTimeout(1000);
      summaries.push(...(await page.locator("summary").allInnerTexts()).map((t) => `${p.name}: ${t}`));
    }
    log.push({ control: "details/summary in main states", found: summaries });
  });
});
