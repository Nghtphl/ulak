// son_rotus §7 preferences (chromium only, untagged): reduced motion, forced colors, 200 % / 400 %
// zoom reflow (WCAG 1.4.10), slow 3G. Main state of every page. Evidence first, soft assertions.
import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import { test, expect, installWallet } from "../fixtures";
import { SON_PAGES, VIEWER, outDir, watch, openReady, overflowReport } from "./son-pages";

const dir = outDir("prefs");
const save = (name: string, data: unknown) => fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(data, null, 2));

/** Motion longer than 10 ms: running animations plus declared animation/transition durations. */
async function motion(page: Page) {
  return page.evaluate(() => {
    const secs = (v: string) => Math.max(0, ...v.split(",").map((x) => (x.trim().endsWith("ms") ? parseFloat(x) / 1000 : parseFloat(x)) || 0));
    const running = document
      .getAnimations()
      .filter((a) => a.playState === "running")
      .map((a) => {
        const t = a.effect?.getTiming();
        const el = (a.effect as KeyframeEffect | null)?.target as Element | null;
        return { name: (a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? a.constructor.name, duration: Number(t?.duration ?? 0), iterations: t?.iterations, el: el ? `${el.tagName.toLowerCase()}.${el.className}` : "" };
      })
      .filter((a) => a.duration > 10 || a.iterations === Infinity);
    const declared: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("body *")) {
      const s = getComputedStyle(el);
      const ad = s.animationName !== "none" ? secs(s.animationDuration) : 0;
      const td = s.transitionProperty !== "none" ? secs(s.transitionDuration) : 0;
      if (ad > 0.01 || td > 0.01) declared.push(`${el.tagName.toLowerCase()}.${typeof el.className === "string" ? el.className : ""} anim ${ad}s trans ${td}s`);
    }
    return { running, declared: declared.slice(0, 20), declaredCount: declared.length };
  });
}

test.describe("reduced motion", () => {
  for (const p of SON_PAGES) {
    test(`prefs reduced-motion ${p.name}`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      // control: same page with motion allowed, to show the probe sees motion when there is some
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await openReady(page, p);
      const control = await motion(page);
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.reload();
      await openReady(page, { ...p, wallet: false }); // wallet binding is already installed
      const idle = await motion(page);
      // hover and focus the first button / link, then look again
      const first = page.locator("main button:visible, main a:visible").first();
      if (await first.count()) {
        await first.hover();
        await page.keyboard.press("Tab");
      }
      const after = await motion(page);
      save(`reduced-motion-${p.name}`, { page: p.path, control, idle, after });
      expect.soft(idle.running, "running animations > 10 ms under reduced motion").toEqual([]);
      expect.soft(idle.declared, "declared animation/transition > 0.01 s under reduced motion").toEqual([]);
      expect.soft(after.running, "running animations after hover/focus").toEqual([]);
    });
  }
});

test.describe("forced colors", () => {
  test.use({ forcedColors: "active" });
  for (const p of SON_PAGES) {
    test(`prefs forced-colors ${p.name}`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
      await openReady(page, p);
      // headless Chromium sometimes keeps the unforced paint after hydration: toggle to force a
      // full style recalc, so the screenshot and computed styles show the forced palette
      await page.emulateMedia({ forcedColors: "none" });
      await page.emulateMedia({ forcedColors: "active" });
      // a no-op style mutation on <html> forces Chromium to re-resolve forced colours everywhere
      await page.evaluate(() => {
        document.documentElement.style.setProperty("--son-repaint", "1");
        void document.body.offsetHeight;
      });
      await page.waitForTimeout(300);
      // prove the emulation took effect: media query and a forced system colour on <body>
      const applied = await page.evaluate(() => ({ adjust: (() => { const out: string[] = []; let e: Element | null = document.querySelector("main .btn, main button, main a, main h1"); while (e) { out.push(`${e.tagName.toLowerCase()}.${typeof (e as HTMLElement).className === "string" ? (e as HTMLElement).className : ""}:${getComputedStyle(e).forcedColorAdjust}/${getComputedStyle(e).color}/${getComputedStyle(e).viewTransitionName}`); e = e.parentElement; } return out; })(), mq: matchMedia("(forced-colors: active)").matches, bodyBg: getComputedStyle(document.body).backgroundColor, link: getComputedStyle(document.querySelector("a")!).color }));
      // button boundaries: forced colors drops backgrounds, so a button needs a visible border
      const buttons = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>("button, .btn, input, select, textarea")]
          .filter((el) => el.getBoundingClientRect().width > 0 && el.type !== "hidden")
          .map((el) => {
            const s = getComputedStyle(el);
            const bw = parseFloat(s.borderTopWidth);
            return { name: (el.getAttribute("aria-label") ?? el.innerText ?? "").trim().slice(0, 40) || el.tagName.toLowerCase(), border: `${s.borderTopStyle} ${bw}px ${s.borderTopColor}`, visible: s.borderTopStyle !== "none" && bw > 0 && !/rgba\(.*, 0\)|transparent/.test(s.borderTopColor) };
          }),
      );
      // focus indicator under forced colors: Tab through, read outline of the focused element
      const focus: { name: string; outline: string; ok: boolean }[] = [];
      for (let i = 0; i < 40; i++) {
        await page.keyboard.press("Tab");
        const f = await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (!el || el === document.body) return null;
          const s = getComputedStyle(el);
          const ow = parseFloat(s.outlineWidth);
          return { name: (el.getAttribute("aria-label") ?? el.innerText ?? el.tagName).trim().slice(0, 40), outline: `${s.outlineStyle} ${ow}px ${s.outlineColor}`, ok: s.outlineStyle !== "none" && ow > 0 && !/rgba\(.*, 0\)|transparent/.test(s.outlineColor) };
        });
        if (!f) break;
        if (focus.length && focus[0].name === f.name && i > 2) break;
        focus.push(f);
      }
      save(`forced-colors-${p.name}`, { page: p.path, applied, buttons, focus });
      // last: a full-page capture taller than the viewport drops the forced-colours emulation in
      // headless Chromium, so nothing may be measured after it
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({ path: path.join(dir, `forced-colors-${p.name}-viewport.png`) });
      await page.screenshot({ path: path.join(dir, `forced-colors-${p.name}.png`), fullPage: true });
      expect.soft(applied.mq, "forced-colors emulation is active").toBe(true);
      expect.soft(buttons.filter((b) => !b.visible).map((b) => b.name), "buttons/fields without a visible border in forced colors").toEqual([]);
      expect.soft(focus.filter((f) => !f.ok).map((f) => f.name), "focused elements without an outline in forced colors").toEqual([]);
    });
  }
});

for (const zoom of [
  { name: "200", viewport: { width: 640, height: 450 }, deviceScaleFactor: 2 },
  { name: "400", viewport: { width: 320, height: 225 }, deviceScaleFactor: 4 },
]) {
  test.describe(`zoom ${zoom.name}%`, () => {
    test.use({ viewport: zoom.viewport, deviceScaleFactor: zoom.deviceScaleFactor });
    for (const p of SON_PAGES) {
      test(`prefs zoom${zoom.name} ${p.name}`, async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await openReady(page, p);
        const overflow = await overflowReport(page);
        // a sticky/fixed header that eats most of a 225 px tall viewport also fails reflow in practice
        const fixed = await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>("body *")]
            .filter((el) => /fixed|sticky/.test(getComputedStyle(el).position))
            .map((el) => `${el.tagName.toLowerCase()}.${el.className} h=${Math.round(el.getBoundingClientRect().height)}`),
        );
        await page.screenshot({ path: path.join(dir, `zoom${zoom.name}-${p.name}.png`), fullPage: true, animations: "disabled" });
        save(`zoom${zoom.name}-${p.name}`, { page: p.path, overflow, fixed });
        expect.soft(overflow.overflowPx, `reflow: horizontal scroll at ${zoom.name}% (${overflow.offenders.join(" | ")})`).toBeLessThanOrEqual(0);
      });
    }
  });
}

test.describe("slow 3G", () => {
  test.describe.configure({ mode: "serial", timeout: 240_000 });
  for (const p of SON_PAGES) {
    test(`prefs slow3g ${p.name}`, async ({ page }) => {
      const w = watch(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 400, downloadThroughput: 51_200, uploadThroughput: 51_200 });
      let bytes = 0;
      page.on("response", async (r) => {
        const len = Number(r.headers()["content-length"] ?? 0);
        bytes += len;
      });
      const samples: { t: number; text: number; h1: string; loading: string; shot?: string }[] = [];
      if (p.wallet !== false) await installWallet(page, { address: VIEWER });
      const t0 = Date.now();
      await page.goto(p.path, { waitUntil: "commit", timeout: 200_000 });
      const marks = [500, 2000, 5000, 10_000, 20_000];
      let firstContent = -1;
      let ready = -1;
      while (Date.now() - t0 < 180_000) {
        const t = Date.now() - t0;
        const s = await page
          .evaluate((re) => {
            const body = document.body?.innerText ?? "";
            const h1 = document.querySelector("h1")?.textContent?.trim() ?? "";
            const loading = [...document.querySelectorAll('[role=status], [aria-busy="true"]')].map((e) => (e as HTMLElement).innerText.trim()).join(" | ") || (/(Loading|Reading)…/.exec(body)?.[0] ?? "");
            return { text: body.trim().length, h1, loading, ready: new RegExp(re).test(body) };
          }, p.ready.source)
          .catch(() => ({ text: 0, h1: "", loading: "", ready: false }));
        if (firstContent < 0 && s.h1) firstContent = t;
        const sample: (typeof samples)[number] = { t, text: s.text, h1: s.h1, loading: s.loading };
        if (marks.length && t >= marks[0]) {
          const m = marks.shift()!;
          sample.shot = `slow3g-${p.name}-${m}ms.png`;
          await page.screenshot({ path: path.join(dir, sample.shot) }).catch(() => {});
        }
        samples.push(sample);
        if (s.ready) {
          ready = t;
          break;
        }
        await page.waitForTimeout(250);
      }
      await page.screenshot({ path: path.join(dir, `slow3g-${p.name}-final.png`) }).catch(() => {});
      const blankUntil = samples.find((s) => s.text > 0)?.t ?? -1;
      const result = { page: p.path, firstContentMs: firstContent, readyMs: ready, blankUntilMs: blankUntil, bytesWithLength: bytes, loadingStatesSeen: [...new Set(samples.map((s) => s.loading).filter(Boolean))], samples: samples.filter((_, i) => i % 4 === 0 || samples[i].shot), errors: w.errors };
      save(`slow3g-${p.name}`, result);
      expect.soft(ready, "page reached its main state on slow 3G").toBeGreaterThan(0);
      expect.soft(firstContent, "a heading is visible on slow 3G").toBeGreaterThan(0);
    });
  }
});
