// son_rotus §7 links (chromium, untagged): every href on every page in its main state.
// Internal → HTTP status (request API) plus the rendered text (soft 404 = 200 + "not found").
// External → target/rel, and whether explorer links point at real data (checked through the
// replay proxy, never the real RPC). Only testnet.snowtrace.io / github.com / build.avax.network
// are fetched, at most one request per second.
import fs from "node:fs";
import path from "node:path";
import { test, expect } from "../fixtures";
import { SON_PAGES, outDir, openReady } from "./son-pages";

test.describe.configure({ mode: "serial", timeout: 300_000 });
const dir = outDir("links");
const PROXY = "http://127.0.0.1:8645";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Link = { page: string; href: string; abs: string; text: string; target: string; rel: string; inHeader: boolean };
const links: Link[] = [];

test("links collect", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // one page, wallet installed once; the "-nowallet" rows have the same links minus the wallet UI
  let first = true;
  for (const p of SON_PAGES.filter((x) => x.wallet !== false)) {
    await openReady(page, { ...p, wallet: first ? undefined : false });
    first = false;
    const found = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].map((a) => ({
        href: a.getAttribute("href")!,
        abs: a.href,
        text: (a.getAttribute("aria-label") ?? a.innerText).trim().replace(/\s+/g, " ").slice(0, 60),
        target: a.target,
        rel: a.rel,
        inHeader: !!a.closest("header, footer"),
      })),
    );
    links.push(...found.map((l) => ({ ...l, page: p.name })));
  }
  fs.writeFileSync(path.join(dir, "links-raw.json"), JSON.stringify({ baseURL, links }, null, 2));
  expect(links.length).toBeGreaterThan(0);
});

test("links internal", async ({ page, request, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const internal = [...new Set(links.filter((l) => l.abs.startsWith(origin)).map((l) => l.abs.split("#")[0]))];
  const out: Record<string, unknown>[] = [];
  for (const url of internal) {
    const res = await request.get(url, { maxRedirects: 0 });
    await page.goto(url);
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(1500);
    const text = await page.locator("main").innerText().catch(() => "");
    const soft404 = res.status() === 200 && /not found|could not be found|not a valid/i.test(text);
    out.push({ url: url.replace(origin, ""), status: res.status(), soft404, h1: await page.locator("h1").first().innerText().catch(() => ""), from: [...new Set(links.filter((l) => l.abs.split("#")[0] === url).map((l) => l.page))] });
  }
  // fragment targets exist on the target page
  const frags = [...new Set(links.filter((l) => l.abs.startsWith(origin) && l.abs.includes("#")).map((l) => l.abs))];
  const fragOut: Record<string, unknown>[] = [];
  for (const f of frags) {
    await page.goto(f);
    await page.waitForLoadState("networkidle").catch(() => {});
    const id = f.split("#")[1];
    fragOut.push({ url: f.replace(origin, ""), targetExists: (await page.locator(`[id="${id}"]`).count()) > 0, targetVisible: await page.locator(`[id="${id}"]`).first().isVisible().catch(() => false) });
  }
  fs.writeFileSync(path.join(dir, "links-internal.json"), JSON.stringify({ internal: out, fragments: fragOut }, null, 2));
  expect.soft(out.filter((o) => (o.status as number) >= 400).map((o) => `${o.url} ${o.status}`).filter((s) => !s.startsWith("/nope ")), "internal links < 400 (except the deliberate /nope)").toEqual([]);
  expect.soft(fragOut.filter((f) => !f.targetExists).map((f) => f.url), "fragment targets exist").toEqual([]);
});

async function rpc(chain: "fuji" | "l1", method: string, params: unknown[]) {
  const r = await fetch(`${PROXY}/${chain}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return (await r.json()) as { result?: unknown; error?: unknown };
}

test("links external", async ({ request, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const ext = links.filter((l) => !l.abs.startsWith(origin));
  const uniq = [...new Map(ext.map((l) => [l.abs, l])).values()];
  const out: Record<string, unknown>[] = [];
  for (const l of uniq) {
    const u = new URL(l.abs);
    let realData = "n/a";
    const tx = /\/tx\/(0x[0-9a-fA-F]{64})/.exec(u.pathname)?.[1];
    const addr = /\/address\/(0x[0-9a-fA-F]{40})/.exec(u.pathname)?.[1];
    if (u.hostname === "testnet.snowtrace.io" && tx) {
      const r = await rpc("fuji", "eth_getTransactionReceipt", [tx]);
      realData = r.result ? `Fuji receipt found (status ${(r.result as { status: string }).status})` : `NO Fuji receipt ${JSON.stringify(r.error ?? null)}`;
    } else if (u.hostname === "testnet.snowtrace.io" && addr) {
      const r = await rpc("fuji", "eth_getCode", [addr, "latest"]);
      realData = typeof r.result === "string" && r.result.length > 2 ? `Fuji contract (${(r.result.length - 2) / 2} bytes)` : `no code on Fuji ${JSON.stringify(r)}`;
    } else if (u.hostname === "build.avax.network" && tx) {
      const r = await rpc("l1", "eth_getTransactionReceipt", [tx]);
      realData = r.result ? `Ulak L1 receipt found (status ${(r.result as { status: string }).status})` : `NO L1 receipt ${JSON.stringify(r.error ?? null)}`;
    }
    let status: number | string = "not fetched";
    if (["testnet.snowtrace.io", "github.com", "build.avax.network"].includes(u.hostname)) {
      await sleep(1100);
      try {
        const res = await request.get(l.abs, { maxRedirects: 5, timeout: 20_000, headers: { "user-agent": "Mozilla/5.0 (link check)" } });
        status = res.status();
      } catch (e) {
        status = `error ${String(e).slice(0, 80)}`;
      }
    }
    out.push({ url: l.abs, text: l.text, target: l.target, rel: l.rel, newTabSafe: l.target !== "_blank" || /noopener|noreferrer/.test(l.rel), status, realData, pages: [...new Set(ext.filter((e) => e.abs === l.abs).map((e) => e.page))] });
  }
  fs.writeFileSync(path.join(dir, "links-external.json"), JSON.stringify(out, null, 2));
  expect.soft(out.filter((o) => !o.newTabSafe).map((o) => o.url), "target=_blank has noopener/noreferrer").toEqual([]);
  expect.soft(out.filter((o) => typeof o.status === "number" && (o.status as number) >= 400 && o.status !== 403).map((o) => `${o.url} ${o.status}`), "external status (403 = the explorer refuses scripted clients)").toEqual([]);
});
