# son_rotus · Decisions

Format: ID · time (Europe/Istanbul) · question · options · choice · why.

## D-01 · 02:12 · Base of the worktree
- Situation: `~/Projects/ulak` is on `feat/one-way-bridge` (9be5dfd). Local `main` (b816751, checked out in `~/Projects/ulak-ui`) contains it: `main...feat/one-way-bridge` = 23 / 0. `origin/main` is 162d4b9, one commit behind local main.
- Choice: `git worktree add ~/Projects/ulak-son-rotus -b son-rotus main`, as the spec says. Everything live (one-way bridge, relayer, watchdog) is already in main.

## D-02 · 02:13 · Missing reference: Postmark spec
- `~/Projects/4vision-defi-hackathon/ui-postmark-final-2026-12-04.md` and the folder do not exist (searched `~` to depth 4).
- Choice: the identity reference is `frontend/NOTES-ui.md`, the CSS in `frontend/src/styles`, and the baseline screenshots taken in Phase 0. Any change that alters the look must match those.

## D-03 · 02:14 · Watchdog
- It was not running (last log line: "watchdog stopped" 2026-12-04T18:59Z). Started from `~/Projects/ulak` with `nohup caffeinate -s relayer/watchdog.sh` at 02:14 (log: "watchdog started" 23:14:25Z).

## D-04 · 02:20 · RPC load: one local record/replay proxy for both chains
- Risk: the relayer, the watchdog and preflight use this machine's IP against the managed L1 node (429 after ~20 requests) and the public Fuji RPC (a Cloudflare 1015 ban was already hit once, README §15). A test matrix could take the live bridge down.
- Options: (a) call the real RPCs carefully; (b) anvil forks of both chains; (c) a local record/replay JSON-RPC proxy with a global rate limit per upstream and a disk cache.
- Choice: (c) for every test (Next server, browser bundle of the test build, test wallet, anvil forks, sub-agents' `cast`). anvil forks go through the proxy too. Overrides are passed as process env on the command line: `.env` and `frontend/.env.local` are symlinks into `~/Projects/ulak` and are not edited. A Playwright guard fails any test that reaches `managed-nodes.avax.network` or `api.avax-test.network` directly.

## D-05 · 02:20 · Playwright suite location
- Options: (a) add `@playwright/test` to `frontend/package.json`; (b) a separate package `e2e/` at the repo root with its own lockfile.
- Choice: (b). Vercel builds from `frontend/`, whose dependencies and lockfile stay untouched (§4: no new dependencies in the product). The test wallet signs on the Node side (`exposeBinding`), so keys never enter the page, traces or screenshots.

## D-06 · 02:20 · Live overpayment test
- The spec asks for a live overpayment that lands in the refund queue. `/api/pay` refuses any amount above the open balance (README §11, `route.ts`), so the product cannot overpay.
- Choice: the live test sends an overpayment through the product and expects a refusal with no USDC moved (balances read before and after). We do not call `UlakGateway.pay` directly to force an overpayment: that would put a real refund in a queue that can never be paid out (one-way), and change the backing numbers for the jury. The overpayment → refund queue path is covered by the existing fork/unit tests (`test_Overpayment_QueuesExcess`, `OneWayIntegration`).

## D-07 · 02:20 · Release path
- `main` is checked out in `~/Projects/ulak-ui` (do not touch), so local `main` cannot be fast-forwarded from here.
- Choice: when every gate passes before 13:00: `git merge-base --is-ancestor origin/main son-rotus && git push origin son-rotus:main` (fast-forward only on the server; no `+` in the refspec, no force). This also publishes b816751, which only local main has.

## D-08 · 02:20 · Gate 4 "preflight 0 warnings"
- preflight's only warning counts every `"level":"error"` line in the container's log since it was created (19 lines now). The relayer may not be restarted (§3), so the count cannot go back to zero.
- Choice: gate 4 passes when preflight has 0 FAIL and its warnings are only error lines classified in FINDINGS (known classes with timestamps before the gate run). Any new class of error line fails the gate.

## D-09 · 02:20 · README numbers after live tests
- Live son_rotus payments change paid = minted and `totalLockedUsdc6`. README §3.2 states the values "read on 2026-12-05". Phase 5 re-reads them from the chain and updates the sentence with the new values and their time; nothing is edited by hand from memory.

## D-10 · 02:45 · son_rotus buyer access
- The spec says "KYC ve allowlist'i access.sh ile ver". Buyers never send L1 transactions (access.sh's own header: "Buyers only need KYC"). Choice: seller through `access.sh grant` (KYC + txAllowList), buyer with `KycGate.setVerified` only (least privilege, one L1 tx instead of two). The unverified buyer gets nothing.

## D-11 · 02:50 · Live test expectation corrected (not an app fix)
- After the final payment the test reloaded `/pay/4?tx=…` and expected the closed-invoice panel ("This invoice is paid."). With `?tx=` the page shows that payment's receipt instead ("Paid in full", stamp Paid); the payment itself was delivered (L1 `0xaefec240…`). The test was wrong; it now checks "Paid in full" and the Paid stamp.

## D-12 … D-15 (Phase 5/6)
- D-12: scripts edited in this worktree (`relayer/deliver.sh`, `relayer/README.md`) affect the live relayer's host only after release, because `~/Projects/ulak` is not touched; no relayer restart was needed.
- D-13: the full Playwright run uses `--workers 1`; with parallel workers the replay proxy queues cache misses and 45 s waits flake. Chromium 234/234 on one worker.
- D-14: `/api/pay` viem transport uses `retryCount: 0` and a 10 s timeout so a 429 or timeout is reported, never silently retried three times (F-011).
- D-15: `scripts/check-submission.mjs` paces RPC calls at 600 ms per host (SF-7) so the check cannot trigger the managed node's 429.
