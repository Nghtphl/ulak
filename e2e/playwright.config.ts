import { defineConfig, devices } from "@playwright/test";

// The app under test runs separately (next start on :3100) against the RPC proxy
// (docs/audit/DECISIONS.md D-04): see e2e/README.md.
const baseURL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100";

export default defineConfig({
  testDir: "./tests",
  outputDir: "./test-results",
  fullyParallel: true,
  workers: Number(process.env.E2E_WORKERS ?? 4),
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["json", { outputFile: "test-results/results.json" }]],
  use: { baseURL, trace: "off", screenshot: "off" },
  snapshotPathTemplate: "{testDir}/__screenshots__/{projectName}/{arg}{ext}",
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, grepInvert: /@live|@fork/ },
    // Needs a build against local anvil forks with an open invoice (tests/fork-focus.spec.ts header).
    { name: "fork", use: { ...devices["Desktop Chrome"] }, grep: /@fork/ },
    { name: "firefox", use: { ...devices["Desktop Firefox"] }, grep: /@matrix/, grepInvert: /@live/ },
    { name: "webkit", use: { ...devices["Desktop Safari"] }, grep: /@matrix/, grepInvert: /@live/ },
    // Live payments: run alone with --project live --workers 1.
    { name: "live", use: { ...devices["Desktop Chrome"] }, grep: /@live/, timeout: 300_000 },
  ],
});
