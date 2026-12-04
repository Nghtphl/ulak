// son_rotus UI matrix (§7): main state of every page × 6 widths × chromium/firefox/webkit.
// Per combination: horizontal overflow, clipped/ellipsis text, overlapping text, console + page
// errors, axe WCAG 2.2 A/AA, full-page screenshot. Evidence is written before any assertion.
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import path from "node:path";
import { test, expect } from "../fixtures";
import { SON_PAGES, outDir, watch, openReady, overflowReport, clipReport, overlapReport } from "./son-pages";

const WIDTHS = [320, 390, 768, 1024, 1440, 1920];
const dir = outDir("matrix");

for (const width of WIDTHS) {
  for (const p of SON_PAGES) {
    test(`matrix ${p.name} w${width} @matrix`, async ({ page }, info) => {
      const w = watch(page);
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      const t0 = Date.now();
      let readyErr = "";
      try {
        await openReady(page, p);
      } catch (e) {
        readyErr = String(e).slice(0, 300);
      }
      const loadMs = Date.now() - t0;
      const overflow = await overflowReport(page);
      const clip = await clipReport(page);
      const overlap = await overlapReport(page);
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      const base = `${info.project.name}-${p.name}-${width}`;
      const result = {
        project: info.project.name,
        page: p.name,
        path: p.path,
        width,
        loadMs,
        readyErr,
        overflow,
        clip,
        overlap,
        errors: w.errors,
        api429: w.api429.length,
        axe: axe.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => n.target.join(" ")).slice(0, 8) })),
      };
      fs.writeFileSync(path.join(dir, `${base}.json`), JSON.stringify(result, null, 2));
      await page.screenshot({ path: path.join(dir, `${base}.png`), fullPage: true, animations: "disabled" });
      if (width === 320) await page.screenshot({ path: path.join(dir, `${base}-viewport.png`), animations: "disabled" });

      expect.soft(readyErr, "page reached its main state").toBe("");
      expect.soft(overflow.overflowPx, `horizontal overflow: ${overflow.offenders.join(" | ")}`).toBeLessThanOrEqual(0);
      expect.soft(clip.clipped, "text clipped by overflow hidden").toEqual([]);
      expect.soft(overlap, "overlapping text").toEqual([]);
      // the document of /nope is a real HTTP 404; Chromium logs that as a console error by design
      const errs = w.errors.filter((e) => !(p.name === "nope" && /status of 404/.test(e)));
      expect.soft(errs, "console / page errors").toEqual([]);
      expect.soft(result.axe.map((v) => `${v.id} (${v.nodes.length})`), "axe WCAG 2.2 A/AA").toEqual([]);
    });
  }
}
