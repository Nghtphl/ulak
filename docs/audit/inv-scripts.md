# son_rotus · Script and relayer inventory (Phase 1, "Script'ler ve relayer")

Date: 2026-12-05 (times in UTC unless marked "local" = Europe/Istanbul, UTC+3).
Worktree: `~/Projects/ulak-son-rotus` (branch `son-rotus`). Read-only audit: no repo file changed
except this one, nothing committed, no tx sent, no `--broadcast`, no relayer/watchdog started or
stopped. `.env` and `frontend/.env.local` were not read (both are symlinks into `~/Projects/ulak`).

**Safety incident, disclosed (no harm):** in the first `deliver.sh` experiment on a scratch copy,
the dummy `.env` set `L1_RPC_URL`, and the per-case override on the command line was silently
overridden by `set -a; . ../.env` (see SF-12). `RELAYER_API` was not in the dummy `.env`, so it fell
back to its default `http://127.0.0.1:8080`, the **live** relayer API. Two `POST /relay` requests
with a fake message ID (`0x22…22`, Fuji block 100) reached the live relayer at 23:34:34Z. It
answered HTTP 500 "error processing message" ("could not fetch warp message from ID: found more
than 1 log: 0"). Effect: 2 Fuji `eth_getLogs` calls by the relayer for block 100, 4 extra
`"level":"error"` log lines (preflight will count them as a WARN). No L1 call, no tx, no restart
(RestartCount stayed 6, StartedAt unchanged). Every later experiment set every endpoint, the
relayer API included, to a fake local server, and used a fake `docker` on `PATH`.

Chain calls made by this audit: 0 to the L1 (directly or through the proxy), 0 to Fuji
(directly or through the proxy), 2 indirect Fuji calls made by the live relayer (above).
Other network calls: GitHub API (icm-services source), Docker Hub (image metadata and pull).

---

## A. Inventory

Legend: chain = what the command reads/writes; tx = can it send a transaction (only with
`--broadcast` where noted); "dry run" = `forge create` without `--broadcast` / `cast estimate`,
which run `eth_estimateGas` on the real node (so dry runs still hit the chain).

### contracts/script/deploy/deploy.sh (sources `../.env`, `set -euo pipefail`)

| ID | Step | What it does | Chain | Tx? | Error paths |
|---|---|---|---|---|---|
| S-001 | `kyc` | deploy KycGate(owner) | L1 | `--broadcast` | `need` missing var → exit 1; `chain_check` wrong chain id → exit 1; forge failure → `set -e` exit |
| S-002 | `book` | deploy InvoiceBook (ICTT rail) | L1 | `--broadcast` | as S-001; missing KYC_GATE/NATIVE_TOKEN_REMOTE/TOKEN_HOME → placeholder `0x…dEaD` in dry run, exit 1 with `--broadcast` |
| S-003 | `router` | deploy PayRouter (ICTT) | Fuji (+L1 read) | `--broadcast` | TREASURY_ADDRESS with code on L1 → exit 1; **L1_RPC_URL used (line 147) but not in `need`** → `set -u` "unbound variable" |
| S-004 | `set-router` | InvoiceBook.setPayRouter once | L1 (+Fuji read) | `--broadcast` | already set → exit 1; no PayRouter code on Fuji → exit 1 |
| S-005 | `operator` | InvoiceBook.setOperator (ictt only) | L1 | `--broadcast` | BRIDGE_MODE≠ictt → prints and exit 0; operator not on txAllowList → exit 1 |
| S-006 | `kyc-batch` | KycGate.setVerifiedBatch(KYC_VERIFIED) | L1 | `--broadcast` | malformed list → cast error, exit |
| S-007 | `verify` | forge verify-contract PayRouter on Routescan | Routescan | no (verification only) | dry run prints command with key masked (`${cmd[*]/$KEY/***}`) |
| S-008 | `status` | read-only code/role checks (ICTT) | L1, Fuji | no | any cast failure inside `$(…)`/conditions is swallowed and printed as "NO code" |
| S-009 | `ow-book` | deploy InvoiceBook (Minter rail) | L1 | `--broadcast` | as S-001 |
| S-010 | `ow-minter` | deploy UlakMinter | L1 | `--broadcast` | no TeleporterMessenger code → exit 1 |
| S-011 | `ow-set-minter` | InvoiceBook.setMinter once | L1 | `--broadcast` | already set / no code → exit 1 |
| S-012 | `ow-mint-enable` | nativeMinter.setEnabled(ULAK_MINTER) only from role None | L1 | `--broadcast` | minter == owner → exit 1; role Admin/Manager → "not touched", exit 1 |
| S-013 | `ow-gateway` | deploy UlakGateway | Fuji (+L1 reads with `--broadcast`) | `--broadcast` | no Teleporter on Fuji / no L1 code → exit 1 |
| S-014 | `ow-set-gateway` | UlakMinter.setGateway once | L1 (+Fuji read) | `--broadcast` | already set; gateway's ULAK_MINTER mismatch → exit 1 |
| S-015 | `ow-collateral` | compute supply vs backing, approve + lockCollateral | P-Chain API, L1 (`eth_getLogs` 0..latest), Fuji | `--broadcast` (2 tx) | curl/jq/python failure → `set -e`; empty term → python syntax error → `read` fails → silent exit |
| S-016 | `ow-relayer-config` | writes `allowed-origin-sender-addresses` into `../relayer/config.json` | none (local file) | no, but **`--broadcast` rewrites the relayer config** (live config if run in `~/Projects/ulak`, see SF-16) | config with ≠1 source → exit 1 |
| S-017 | `ow-verify` | verify UlakGateway on Routescan | Routescan | no | as S-007 |
| S-018 | `ow-l1-bytecode` | local anvil :8599, deploy same code, compare runtime code with L1 | L1 reads, local anvil | local only | forge failure → empty address → printed as "MISMATCH" (misleading); `sleep 2` race on anvil start |
| S-019 | `ow-demote-cmd` | prints (never runs) the nativeMinter `setNone(owner)` command | none | no | key printed as literal `"$L1_OWNER_PRIVATE_KEY"` (escaped), not its value |
| S-020 | `ow-status` | read-only checks of the one-way setup | L1, Fuji | no | ~15 un-throttled L1 calls in a row (429 risk, see SF-8) |
| S-021 | no/unknown step | prints lines 2–55 of the script, exit 1 | none | no | prints 3 code lines (52–55) after the header (cosmetic) |

### contracts/script/ops/access.sh

| ID | Command | What | Chain | Tx? | Error paths |
|---|---|---|---|---|---|
| S-022 | `grant <addr>` | KycGate.setVerified(true) + txAllowList.setEnabled (only from None) | L1 | `--broadcast` (≤2 tx) | bad args → usage, exit 1; wrong chain id → exit 1; Admin/Manager never touched |
| S-023 | `revoke <addr>` | setVerified(false) + txAllowList.setNone (only from Enabled) | L1 | `--broadcast` | same |
| S-024 | `show <addr>` | reads role and KYC | L1 | no | cast failure → `set -e` exit |
| S-025 | bad args | prints header, exit 1 | none | no | — |

With `--broadcast`, `cast send … --json | jq` prints `status`; a reverted tx (`0x0`) is printed but the script continues and exits 0.

### contracts/script/ictt/ictt.sh (legacy ICTT path, not live)

| ID | Step | What | Chain | Tx? | Error paths |
|---|---|---|---|---|---|
| S-026 | `home` | deploy ERC20TokenHome | Fuji | `--broadcast` | USDC decimals ≠ 6 → **silent** exit 1 (bare `[[ ]]`, line 72) |
| S-027 | `l1-registry` | deploy TeleporterRegistry | L1 | `--broadcast` | no Teleporter → exit 1 |
| S-028 | `remote` | deploy NativeTokenRemote | L1 | `--broadcast` | — |
| S-029 | `allow-mint` | nativeMinter.setEnabled(remote) | L1 | `--broadcast` | owner not Admin → exit 1 (no role-None guard unlike deploy.sh S-012) |
| S-030 | `register` | registerWithHome (needs L1→C relaying, which does not exist) | L1 | `--broadcast` | — |
| S-031 | `collateral` | approve + addCollateral | Fuji | `--broadcast` | not registered / amount mismatch → exit 1 |
| S-032 | `test-transfer` | approve + send 0.5 USDC | Fuji | `--broadcast` | — |
| S-033 | `status` | read-only | Fuji, L1 | no | exits **1** when TREASURY_ADDRESS is unset (last command `[[ -n … ]] && echo`, line 149) |
| S-034 | unknown step | usage, exit 1 | none | no | — |

### scripts/preflight.sh (read-only; `set -uo pipefail`, no `-e`)

| ID | Check | Chain | Tx? | Error paths (E = run on a copy against fakes, R = reading) |
|---|---|---|---|---|
| S-035 | 1. container running, `/health` `relayers-all`, error lines in whole log, last `MessageExecuted` in last 2,000 L1 blocks | docker, relayer API, L1 (3 calls) | no | docker missing → FAIL "not running: relayer/run.sh" (E); **L1 `eth_getLogs` failure reported as "no delivery in the last 2,000 blocks"** (E, line 63: the pipe into `jq` hides the failure) |
| S-036 | 2. relayer L1 balance → deliveries left | L1 (2 calls) | no | 429/down → 4 tries (0/5/15/30 s) then FAIL (E) |
| S-037 | 3. platform AVAX on Fuji | Fuji | no | FAIL on RPC error |
| S-038 | 4. L1 validator balance on the P-Chain | P-Chain API | no | bad/empty JSON → FAIL (E); `price` = 0 would divide by zero at line 100 (R, not reachable in practice) |
| S-039 | 5. paid == minted, every PaymentSent `messageReceived` | Fuji, L1 (1 + N calls, 1 s apart), Routescan | no | Routescan down / "No records" / HTML → WARN only (E); **minted > paid shown as WARN "-1 usdc6 in flight"** (E, SF-9) |

### scripts/check-submission.mjs

| ID | Mode | What | Chain | Tx? | Error paths |
|---|---|---|---|---|---|
| S-040 | default | README/hackathon.json/git/secret checks, then live demo URL and every on-chain claim | Fuji, **L1 managed RPC (≈24 calls, no throttle)**, Routescan, Vercel | no | any RPC error / non-JSON 429 body → `fail` line (SF-7) |
| S-041 | `--json` | same, JSON report | same | no | same |
| S-042 | `--offline` | no network | none | no | **Run (E): exit 1, 3 failures: README has 31 TODO placeholders, "Demo video" row has no link, `links.demoVideo` missing** (SF-17) |

### relayer/

| ID | Command | What | Chain | Tx? | Error paths |
|---|---|---|---|---|---|
| S-043 | `run.sh [start]` | sources `../.env`, creates volume, chowns it, `docker run -d --restart unless-stopped` with `ACCOUNT_PRIVATE_KEY` in the container env, bind-mounts `config.json` | the relayer then reads Fuji (RPC+WS), P-Chain, L1 and **sends L1 delivery txs** | indirectly (relayer) | existing container → `docker run` name conflict → exit; docker missing → exit |
| S-044 | `run.sh logs` | `docker logs -f` | none | no | — |
| S-045 | `run.sh stop` | `docker rm -f` (stops the live relayer: red line) | none | no | — |
| S-046 | `run.sh <other>` | usage, exit 1 | none | no | — |
| S-047 | `deliver.sh <fuji tx>` | Fuji receipt → Teleporter ID + Warp ID → `messageReceived` on L1 → `POST /relay` → wait `messageReceived` (9×) → L1 receipt → `MessageExecuted`? | Fuji, L1 (via l1.sh), relayer API, docker logs | **yes, indirectly: the relayer sends the L1 delivery tx** | see section C; exits 0 delivered/already, 1 errors, 2 delivered-but-execution-failed |
| S-048 | `watchdog.sh` ensure_relayer | every 60 s: `docker inspect`; stopped → `docker start`; missing → `run.sh start`; waits ≤60 s for API | docker | indirectly (starts the relayer) | docker daemon down → treated as "missing" → `run.sh` fails → logged, payment check skipped (E) |
| S-049 | `watchdog.sh` check_payments | Fuji head, Routescan getLogs (fromBlock 0), `totalPaidUsdc6` guard, per unseen payment older than 45 s: `messageReceived` → `deliver.sh` | Fuji, Routescan, L1 (via l1.sh) | indirectly (via deliver.sh) | see section C |
| S-050 | `l1.sh` `l1 …` | every L1 read: ≥10 s gap via `relayer/.l1-last-call`, retries after 30/60/120 s | L1 | no | see section C |
| S-051 | `l1.sh` `l1_wait_turn` | reads/writes the stamp file | none | no | empty stamp → no wait (E); garbage stamp → `set -u` "unbound variable" (E); future stamp → sleeps until then (E, slept 3,610 s with a +1 h stamp) |

Not listed in the task but shellchecked: `frontend/scripts/gen-abi.sh` (no warnings).

---

## B. ShellCheck

Image: `koalaman/shellcheck:stable`, ShellCheck **0.12.0**, digest
`sha256:c9a9cafadb136460fb5a362f6d111427486be1762adb3493d80a56a53c1cc00f` (pulled 2026-12-05; the
Docker Hub API reports the same digest for tag `stable`, namespace `koalaman`, 29.3 M pulls).
It is not a "Docker Official Image"; `koalaman` is the ShellCheck author's own namespace, the one
the ShellCheck README points to.

Command (repo mounted read-only; `.env` is a symlink out of the mount, so the container cannot read it):

```bash
docker run --rm -v "$PWD:/mnt:ro" -w /mnt koalaman/shellcheck:stable -x -P SCRIPTDIR -s bash -f gcc \
  contracts/script/deploy/deploy.sh contracts/script/ictt/ictt.sh contracts/script/ops/access.sh \
  frontend/scripts/gen-abi.sh relayer/deliver.sh relayer/l1.sh relayer/run.sh relayer/watchdog.sh scripts/preflight.sh
```

### Default checks: every finding

| file:line | Code | Class | Note |
|---|---|---|---|
| relayer/deliver.sh:57 | SC2337 (warning) | **real bug, low impact** | `docker logs --tail 3 … \| grep -q "429"` under `pipefail`: if `grep -q` exits before `docker logs` finishes, the pipe returns 141 and a real 429 is read as "not a 429" → no retry, exit 1 (the watchdog retries next round). Fix: `grep -q 429 < <(docker logs --tail 3 …)` or test `$out`. |
| relayer/watchdog.sh:17 | SC2164 (warning) | style | `cd "$(dirname "$0")"` cannot realistically fail; add `\|\| exit 1` anyway (no `-e` in this script, so a failed `cd` would source `../.env` relative to the caller's cwd). |
| scripts/preflight.sh:14 | SC2164 (warning) | style | same as above |
| contracts/script/ops/access.sh:53 | SC2015 (info) | false positive | B is `echo`, cannot fail |
| contracts/script/ops/access.sh:60 | SC2015 (info) | false positive | same |
| scripts/preflight.sh:53 | SC2015 (info) | false positive | `ok` is `printf`, cannot fail |
| relayer/watchdog.sh:70 | SC2013 (info) | false positive | word splitting is intended (one hex amount per word) |
| deploy.sh:54, ictt.sh:26, access.sh:21, run.sh:16, deliver.sh:17, watchdog.sh:18, preflight.sh:15 | SC1091 (info) | expected | `.env` deliberately not followed (outside the read-only mount) |

With `-P SCRIPTDIR`, `relayer/l1.sh` is followed from deliver.sh and watchdog.sh; it adds no finding.

### Optional checks (`-o all`), counts and classification

| Code | Count | Class |
|---|---|---|
| SC2250 (braces) | 694 | style |
| SC2312 (masked return in `$(…)`) | 67 | style; the real consequences are listed in C (status steps print "NO code" on RPC errors) |
| SC2292 (`[[ ]]`) | 42 | style |
| SC2154 (unassigned var) | 30 | false positive (variables come from `.env`), **except deploy.sh:147** `L1_RPC_URL` in `router` is not in `need` (real, minor: "unbound variable" instead of "missing L1_RPC_URL in .env") |
| SC2310 / SC2311 (set -e disabled in condition / `$(…)`) | 26 / 20 | reviewed: false positives. `addr_or_placeholder`'s `exit 1` in a `$(…)` still stops the script because `var=$(f)` takes `f`'s status under `set -e`; `has_code` in conditions is intended |
| SC2338 (`==` vs `=`) | 15 | style |
| SC2248 (quote) | 6 | style |

Raw outputs (scratch, not in the repo): `/private/tmp/claude-501/s/696323835625/scratchpad/sc-default.txt`,
`/private/tmp/claude-501/s/696323835625/scratchpad/sc-all.txt`.

---

## C. Error paths (preflight, watchdog, deliver, l1.sh)

Method: copies in `/private/tmp/claude-501/s/696323835625/scratchpad/s/work/` with a dummy `.env`
(no secrets), a fake JSON-RPC/HTTP server (`fake_rpc.py`: per-path 429, HTML, `messageReceived`
true/false, a Fuji receipt with Teleporter + Warp logs for one hash and `null` for others,
Routescan variants, relayer `/health` and `/relay` 200/500/zero-hash), a fake `docker` and a fake
`sleep` on `PATH` (records waits instead of waiting). watchdog/preflight copies had their
hard-coded Routescan, P-Chain and `127.0.0.1:8080` URLs replaced with the fake (diff checked) and the
watchdog loop reduced to one round. `run.sh` in the copy is a stub that fails.

| Scenario | l1.sh | deliver.sh | watchdog.sh | preflight.sh |
|---|---|---|---|---|
| L1 HTTP 429 | E: detected ("HTTP 429 rate limit"), waits 30/60/120 s (+10 s gap each), returns 1 after ~4 min | E: "Could not read the L1 **()**" — the reason is lost (SF-6), exit 1 | E: "cannot read the L1 **()**; trying again next round" | E: own backoff 0/5/15/30 s per call, FAIL lines; does not share the l1.sh stamp (SF-8) |
| L1 down (connection refused) | E: same retries, error text with URL masked as `<rpc>` | E: as above | E: as above | E: FAIL |
| L1 returns HTML (Cloudflare page) | E: "deserialization error … <html>…" | E: exit 1 | E: next round | E: FAIL |
| Fuji RPC down | — | R: `cast receipt` fails → `set -e` exit with cast's message | R: "cannot read the Fuji head; trying again next round" | R: FAIL step 3, `toBlock` falls back to 99999999 |
| docker missing / daemon down | — | E: `/relay` failure path prints "Cannot connect to the Docker daemon" as "last relayer log lines"; 429 check false → no retry | E: treated as "container gone" → `run.sh start` every round → logged "relayer/run.sh failed"; payments not checked | E: FAIL "container … is not running" |
| relayer API down | — | E: "Relayer API not reachable … (HTTP 000)", exit 1 | E: waits 60 s for API, then logs | E: FAIL `/health` |
| wrong / unknown tx hash | — | **E: hangs forever** (`cast receipt` polls until found: 243 requests in 60 s against the fake; against the public Fuji RPC that is ~4 req/s) (SF-3) | n/a (hashes come from Routescan) | n/a |
| already delivered (before POST) | — | E: "Already delivered to the L1. Nothing to do.", exit 0 | E: marks it delivered, logs "delivered" | E: OK |
| already delivered between check and POST (race) or message not routed | — | **E: `/relay` answers 200 with hash `0x00…00`** (v1.8.4 `ProcessMessage` returns `common.Hash{}, nil` when `ShouldSendMessage` is false) → `l1 receipt 0x00…00` **hangs forever** (E, killed by `timeout 30`) (SF-4) | the watchdog runs deliver.sh synchronously → the watchdog stops working | — |
| `/relay` 500 + "429" in relayer log | — | E: 3 × 60 s waits (the third wait is after the last attempt), then exit 1 | next round | — |
| `/relay` 200 but message never appears on L1 | — | E: 9 reads ~10 s apart, "Not seen on the L1 after about 90 s", exit 1; with 429s each read can take ~4 min, so up to ~37 min while the watchdog is blocked | retried every round, ≥9 L1 reads per round | — |
| delivered but execution failed | — | R: if deliver.sh delivered: exit 2 with retry instructions. If the live relayer delivered: "Already delivered", exit 0 (SF-5) | R: `messageReceived` is true → logged "delivered", never re-checked (SF-5) | R: WARN "in flight (normal for a few seconds)" forever |
| Routescan down / HTML 502 / JSON rate-limit / "No records found" | — | — | E: "Routescan log API unavailable (…)"; "No records found" (status 0) is also called "unavailable" | E: WARN, relies on paid = minted |
| Routescan lagging (cached) | — | — | R: guard sums listed amounts vs `totalPaidUsdc6`, logs "index is behind", still checks what it lists | R: no guard; may say "all N delivered" while N is short; paid = minted line catches it |
| unexpected JSON (item without `timeStamp`) | — | — | **E: `$((c))` with `c=null` under `set -u` → "null: unbound variable" kills the parsing subshell; nothing is checked; message only on stderr, not in watchdog.log** (SF-11) | R: `timeStamp` not used |
| arithmetic on empty strings under `set -u` | E: empty stamp → treated as 0 (OK); `abc` → crash | R: `block` from `cast to-dec` cannot be empty after status check | E: see above; `listed` always numeric; `paid` empty → guard skipped (OK) | R: `$((DELIVERY_GAS * fee))` only after a successful read; `${n:-0}` guarded; `price` 0 → division error (unreachable) |
| env override on the command line | — | **E: `L1_RPC_URL=… relayer/deliver.sh` is ignored when `.env` sets it** (`set -a; . ../.env` after the env is inherited) (SF-12) | same | same |

---

## D. Relayer: config.json vs icm-relayer v1.8.4, and the restarts

Source: tag `icm-relayer-v1.8.4` = commit `95f33c1958213ffe31a6273918d8f845018e3d2b` (GitHub API,
tarball unpacked in scratch). Running image `avaplatform/icm-relayer:v1.8.4`, digest
`sha256:08a079301a7863a562389e84f6a5abd58444abe3ceb7241f4c49a24b3b066074` = Docker Hub's digest for
tag v1.8.4 (`docker image inspect`, read-only).

### D.1 Keys

The relayer loads the file with viper `UnmarshalExact` (`relayer/config/viper.go:83`), so an unknown
key would stop it at start; it starts, so every key is at least syntactically valid. Effect check:

| Key | Defined at (v1.8.4) | Value | Effect, as intended? |
|---|---|---|---|
| `log-level` | config/config.go:61 | info | yes |
| `info-api.base-url`, `p-chain-api.base-url` | config.go:67-68 | public Fuji API | yes; the P-Chain API timed out during Mac sleep (20:16–20:26, 22:38), stretching restarts (D.3) |
| `storage-location` | config.go:62 | `/data/icm-relayer-storage` (volume) | yes; with `process-missed-blocks: false` the stored checkpoint is not used for the start height |
| `process-missed-blocks` | config.go:71; used only at relayer/main/main.go:564-567 | false | **only sets the start height to `head + 1`**. It does **not** disable catch-up on resubscribe or the hourly idle catch-up (D.2) |
| `source-blockchains[0].subnet-id`, `blockchain-id` | config/source_blockchain.go:19-20 | Fuji C-Chain | yes (match README table) |
| `…rpc-endpoint.base-url` | source_blockchain.go:21 | public Fuji RPC | used for range `eth_getLogs` (catch-up), start head, `/relay` Warp lookups. **This endpoint caps `eth_getLogs` at 100 blocks**; the relayer asks for 200 (D.2) |
| `…ws-endpoint.base-url` | source_blockchain.go:22 | public Fuji WS | live subscription; drops observed (close 1006, i/o timeout) |
| `…message-contracts.<Teleporter>.message-format` | source_blockchain.go:171 | teleporter | yes |
| `…settings.reward-address` | messages/teleporter config, used at message_handler.go:260 | `0xaAeB…EaCd` | yes (reward address in receipts) |
| `…supported-destinations[0].blockchain-id` | source_blockchain.go:24, 153 | Ulak L1 | yes; no `addresses` → any destination address |
| `…allowed-origin-sender-addresses` | source_blockchain.go:26; used in database/relayer_id.go:120 | `[UlakGateway]` | yes: relayer IDs are built only for this sender; other senders get "Application relayer not found. Skipping" (message_coordinator.go:118-190). Applies to `/relay` as well |
| `destination-blockchains[0].subnet-id`, `blockchain-id`, `rpc-endpoint` | destination_blockchain.go:33-35 | Ulak L1, managed RPC | yes |
| key | env `ACCOUNT_PRIVATE_KEY` → viper `AutomaticEnv` + `-`→`_` replacer → `account-private-key` (viper.go:32-34, 89-121) | from run.sh | yes, applied to every destination. Note: visible in `docker inspect` (SF-13) |

Not set, defaults fine: `api-port` 8080, `metrics-port` 9090, `max-concurrent-messages`,
`signature-cache-size`, `db-write-interval-seconds`, `process-historical-blocks-from-height`.
**No key exists for the `eth_getLogs` range size or the idle interval** (checked in v1.8.4 and in
`main` today: `MaxBlocksPerRequest = 200` const, `idleCheckpointInterval = time.Hour` const).

### D.2 Root cause of "block range too large" with process-missed-blocks=false

Code (v1.8.4):
- `vms/evm/subscriber.go:29` `MaxBlocksPerRequest = 200`, `:39` `strictTailBlocks = 10`.
- `subscriber.go:180-216` `ProcessFromHeight`: everything except the last 10 blocks is fetched with
  range `eth_getLogs` in chunks of up to 200 blocks; the first failing chunk sends the error to
  `errChan` (`:203`).
- `subscriber.go:350-376`: each range call is retried only within `DefaultRPCTimeout` (5 s); the
  public Fuji RPC answers "block range too large: … exceeds the maximum of 100 blocks" every time.
- `subscriber.go:385-412` `Subscribe` and `:438-453` `catchUpToHead`: **every (re)subscribe** catches
  up from `highestDispatchedBlock + 1` to the node's head.
- `subscriber.go:424-432` `ProcessIdleBlocks`: **every idle tick** does the same catch-up unless a
  live block was dispatched since the previous tick.
- `relayer/listener.go:29` `idleCheckpointInterval = time.Hour`; `:186-190` ticker; `:191-198` WS
  error → `reconnectToSubscriber` → `Subscribe`; `:175-178` any `errChan` error → listener returns →
  "Relayer exiting with error" (fatal) → process exits → Docker `unless-stopped` restarts it →
  `main.go:564` starts from the head again.
- `highestDispatchedBlock` only moves with a matching live log (a Teleporter message from
  UlakGateway) or a successful catch-up. After a start it stays at the start head, so any catch-up
  more than ~110 blocks later (~2.6 min at the measured 1.44 s/block) has a first chunk >100 blocks
  and kills the relayer.

So there are two triggers, both independent of `process-missed-blocks`:
1. **Hourly idle tick**, exactly 1 h after "Listener initialized", whenever no UlakGateway payment
   was relayed live in that hour.
2. **WebSocket drop** (close 1006 / i/o timeout) more than ~2.6 min after the last start or the last
   live payment.

Timeline from `docker logs` (sanitized, URLs removed):

| Crash (UTC) | Trigger | Catch-up range | Range of the failing call | Restart → listener ready | Blind window |
|---|---|---|---|---|---|
| 19:17:55 | WS close 1006 at 19:17:20 | 62102082–62102916 | [62102082, 62102281] | 19:17:57 → 19:19:05 | ~1 min 45 s |
| 19:44:18 | WS close 1006 at 19:29:13 | 62102965–62104069 | [62102965, 62103164]; 15 min between the call and its error although the retry budget is 5 s: most likely the Docker VM was suspended (Mac dark-wake cycle 22:26–22:44 local) | 19:44:20 → 19:45:02 | ~45 s plus the short WS outage (the new subscription was open from 19:29) |
| 20:04:28 | WS i/o timeout at 20:04:24 | 62104136–62104945 | [62104136, 62104335] | 20:04:30 → **20:26:31** | **~22 min** (P-Chain API timeouts) |
| 21:26:35 | idle tick (20:26:31 + 1 h) | 62105881–62108405 | [62105881, 62106080] | 21:26:37 → 21:26:46 | ~15 s |
| 22:26:49 | idle tick (21:26:46 + 1 h) | 62108418–62110952 | [62108418, 62108617] | 22:26:51 → 22:27:00 | ~15 s |
| 22:30:54 | WS close 1006 at 22:30:50 | 62110965–62111166 | [62110965, 62111156] (192 + 10 strict tail) | 22:32:20 → **22:43:51** | **~13 min** (stake connection retries) |
| **23:43:55** | idle tick (22:43:51 + 1 h) | 62111650–62114144 | [62111650, 62111849] | 23:43:57 → 23:44:05 | ~13 s |

The last row was **predicted before it happened** (from the 22:43:51 "Listener initialized" + 1 h)
and confirmed read-only at 23:47 (RestartCount 6 → 7). The ~190-block ranges in the task
description are the last row of a range that started ~202 blocks back: 192 range blocks plus the 10
strict-tail blocks. Next expected idle crashes, if no payment is relayed live in between:
≈00:44:05Z, then roughly every hour (+~15 s drift per cycle).

**Mac sleep correlation** (`pmset -g log`, local time): every WS-drop crash falls in a sleep / dark-wake
cycle: 19:17Z = 22:17 local (dark wakes 22:16:31–22:19:58); 19:29Z = 22:29 (22:26:23–22:28:50);
20:04Z = 23:04 (23:02:09–23:04:09; the 22-min restart ended right after the 23:25:19 full wake);
22:30Z = 01:30:50 (Maintenance Sleep 01:30:28 for 108 s; ready only after the 01:43:41 wake). The two
idle-tick crashes (21:26Z, 22:26Z) and 23:43Z do not depend on sleep. `caffeinate -s` only prevents
sleep **on AC power**; the log shows the Mac running on battery at 23:25 and 23:50 local.

**Consequence.** On each crash the process exits; Docker restarts it; it starts from the head. A
UlakGateway payment whose block falls in the blind window (from the WS drop / tick until "Listener
initialized") is **never relayed by the relayer**. Nothing is lost (USDC stays locked in UlakGateway)
and the watchdog recovers it with `deliver.sh` after ≥45 s grace + ≤60 s interval + ~10–30 s, i.e.
the buyer waits ~2 min instead of 2–4 s; without the watchdog it stays stuck until someone runs
preflight + deliver.sh. A delivery that is in progress when the process exits is also cut off.

**What would prevent it** (a config change of the live relayer is a red line for this audit; user
decision, see SF-1):
- No config key controls the range size or the idle interval in v1.8.4 (nor in `main`).
- The only config lever is `source-blockchains[0].rpc-endpoint.base-url`: point it at a Fuji RPC that
  accepts a 200-block `eth_getLogs`, or at a small local proxy that splits `eth_getLogs` ranges into
  ≤100-block calls and forwards everything else. Not tested here (an outside RPC probe was refused
  by the permission classifier).
- Operational: a UlakGateway payment relayed live since the previous tick makes that tick skip
  (`dispatchedSinceIdleCheck`), so jury payments suppress ticks by themselves; deliberate hourly
  keep-alive payments would exceed the §0 tx budget, so time demo payments away from the next tick
  instead (SF-1); keep the Mac on AC with `caffeinate -s` so the WS
  does not drop; keep the watchdog running.

---

## Candidate findings

Severity guess: P0 money/security/demo-breaking, P1 wrong behaviour, P2 friction, P3 cosmetic.

| ID | Sev | Symptom | Root cause (file:line) | Reproduction | Proposed fix |
|---|---|---|---|---|---|
| SF-1 | **P1** (demo-degrading) | Live relayer exits about every hour and on every WS drop; 7 restarts by 23:44Z; payments in the blind window (13 s – 22 min) are skipped and only recovered by the watchdog after ~2 min | icm-relayer v1.8.4 `vms/evm/subscriber.go:29,198-203` (200-block chunks), `relayer/listener.go:29,175-198` (hourly idle catch-up, resubscribe catch-up, exit on error) vs the public Fuji RPC 100-block cap configured in `relayer/config.json` `source-blockchains[0].rpc-endpoint` | `docker logs ulak-icm-relayer 2>&1 \| grep -E 'Listener initialized\|Listener received error'`; next crash = last "Listener initialized" + 1 h if no payment relayed in between (verified at 23:43:55Z) | **User decision** (changes the live relayer). (1) Verify a candidate Fuji RPC first: `curl -s -X POST -H 'content-type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"eth_getLogs","params":[{"fromBlock":"0x3B3C3F0","toBlock":"0x3B3C4B7","address":"0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf"}]}' <CANDIDATE_FUJI_RPC>` must return `result`, not "block range too large". (2) In `~/Projects/ulak`: `jq --arg u '<CANDIDATE_FUJI_RPC>' '.["source-blockchains"][0]["rpc-endpoint"]["base-url"]=$u' relayer/config.json > /tmp/c.json && cat /tmp/c.json > relayer/config.json` (writing through `cat >` keeps the inode of the single-file bind mount; `mv` would not), then `docker restart ulak-icm-relayer`; if the log's "Config" line still shows the old URL, `relayer/run.sh stop && relayer/run.sh`. Blocks 62112752–62112951 in the probe = 200 blocks. (3) Check `docker logs` for "Processing block range" without errors at the next tick. If no verified RPC: keep config, keep watchdog + `caffeinate -s` on AC, and **time demo payments**: before each one run `docker logs ulak-icm-relayer 2>&1 \| grep "Listener initialized" \| tail -1`, add 1 h, and do not pay within ~1 min of that time if no payment was relayed live in the past hour (a live-relayed payment arms the skip for the next tick, so jury payments suppress later ticks by themselves). Do **not** send hourly keep-alive payments: ~15 would be needed until 15:00Z, above the §0 budget (8 Fuji payments). Predicted tick times drift ~14 s per cycle and are invalidated by any WS drop or live payment. Also correct relayer/README.md (SF-2). |
| SF-2 | P2 (docs) | relayer/README.md says the 200-block catch-up happens "on start" and that `process-missed-blocks: false` avoids it; it still happens hourly and on every WS drop. It also quotes the `/relay` 500 body as "failed to check … 429", but v1.8.4 returns only "error processing message" (the 429 text is in the log). (README.md:257 and :446 "starts from the chain head" are correct; leave them) | relayer/README.md:44-49, :81 | compare with D.2 and `relayer/api/relay_message.go` (`http.Error(w, "error processing message", 500)`) | Rewrite the "Missed blocks" paragraph: start height only; hourly/WS catch-up still crashes; the watchdog covers it. |
| SF-3 | P2 | `relayer/deliver.sh <typo or non-Fuji hash>` hangs forever and polls the Fuji RPC ~4 req/s | relayer/deliver.sh:29 `cast receipt` without `--async` (cast waits until the tx exists) | copy + fake RPC: unknown hash → killed by `timeout` after 30–60 s, 243 requests/60 s | `cast receipt "$TX" --async --json …` and treat empty/`null` as "unknown tx" (exit 1) |
| SF-4 | P2 | If the message is delivered between deliver.sh's check and its `POST /relay` (two deliverers, or a delivery landing late), `/relay` returns 200 with tx hash `0x00…00`, and `l1 receipt 0x00…00` hangs forever; run from the watchdog, the **watchdog stops recovering anything** | relayer/deliver.sh:70-77; v1.8.4 `messages/teleporter/message_handler.go:336-338` returns `common.Hash{}, nil` when `ShouldSendMessage` is false | fake `/relay` returning zero hash → `l1 receipt` killed by `timeout 30` | After `/relay`: if `l1_tx` is all zeros → re-read `messageReceived` and exit 0 "already delivered"; use `cast receipt --async`; add an overall `timeout` around deliver.sh in watchdog.sh:91 |
| SF-5 | P2 | A message received on the L1 but whose execution failed (Teleporter stored it) is reported as delivered by the watchdog and as "Already delivered" by deliver.sh; preflight shows only a WARN "in flight (normal …)" forever | relayer/watchdog.sh:85-88, relayer/deliver.sh:39-40, scripts/preflight.sh:114; Teleporter `messageReceived` is true even when execution failed (`receivedFailedMessageHashes`, TeleporterMessenger.sol:89, 835) | reasoning (would need a failing execution) | Also read `receivedFailedMessageHashes(id)` (non-zero = failed): watchdog logs "EXECUTION FAILED … retryMessageExecution", deliver.sh exits 2; preflight FAILs when paid ≠ minted for longer than a grace period |
| SF-6 | P3 | Error messages show an empty reason: "Could not read the L1 ()", "cannot read the L1 ()" | relayer/l1.sh:35 sets `L1_LAST_ERROR` inside `$(l1 …)` subshells (deliver.sh:37-38, watchdog.sh:81) | E: copy + 429 fake | write the last error to a file next to the stamp (e.g. `relayer/.l1-last-error`) and read it in callers |
| SF-7 | **P1 (process)** | `node scripts/check-submission.mjs` (online) sends ~24 back-to-back calls to the managed L1 RPC (1 chainId + 3 deployments × 3 + 7 L1 demo txs × 2) from the relayer's IP: above the ~20-call 429 threshold and above SON_ROTUS §3's 2 req/s limit; a 429 during a live delivery makes the relayer exit (README "A 429 can also make…"); 429's non-JSON body becomes a false `fail` | scripts/check-submission.mjs:109-112, 130-175 (no pacing) | count from hackathon.json (done); do **not** run it online near the demo | Run with `--offline` plus a paced online run well before the jury window; or add `await new Promise(r=>setTimeout(r,600))` between L1 calls and handle `r.status===429` explicitly |
| SF-8 | P2 | preflight makes 6 + N L1 calls about 1 s apart with its own retry, ignoring the shared `relayer/.l1-last-call` gap; running it while the watchdog runs adds to the relayer's 429 risk | scripts/preflight.sh:31-38, 127, 135 | read; E shows the backoff pattern | `. relayer/l1.sh` and use its `l1`; or `sleep 3` between the per-payment reads |
| SF-9 | P2 | preflight shows minted > paid (a backing invariant break) as WARN "-N usdc6 in flight"; shows an L1 `eth_getLogs` failure as "no delivery on the L1 in the last 2,000 blocks" | scripts/preflight.sh:112-114; :63 (pipe hides the `l1` failure) | E: copy with fake paid 0 / minted 1, and with a fake that cannot answer `eth_getLogs` | FAIL when `minted > paid`; capture `l1 logs` into a variable first and WARN "could not read" on failure |
| SF-10 | P3 | deliver.sh may not retry a real 429 (SC2337 race), detects 429 only from the last 3 log lines, and sleeps 60 s after the final attempt | relayer/deliver.sh:52-63 | E: copy with fake 500 + fake docker log → 3 × 60 s waits | `grep -q 429 < <(docker logs --tail 20 …)`; skip the sleep when `attempt` is 3 |
| SF-11 | P3 | Unexpected Routescan JSON (no `timeStamp`) silently disables the payment check (no line in watchdog.log); "No records found" is logged as "unavailable" | relayer/watchdog.sh:99-100 (`$((c))` under `set -u`), :65-67 | E: fake Routescan without `timeStamp` → "null: unbound variable" on stderr only | `jq -r '… \(.timeStamp // "0")'` and validate `^0x[0-9a-f]+$\|^[0-9]+$`; treat status 0 + "No records found" as an empty list |
| SF-12 | P3 | Per-run env overrides are ignored for variables that `.env` defines (`L1_RPC_URL=… relayer/deliver.sh` uses `.env`'s value); `RELAYER_API` defaults to the live relayer. This caused the disclosed incident above | relayer/deliver.sh:17, watchdog.sh:18, preflight.sh:15, run.sh:16 (`set -a; . ../.env` after inheriting the env) | E: dummy `.env` + command-line override → override ignored | Source `.env` into defaults only: e.g. save `"$@"`-time env with `declare -p` for a whitelist, or document "edit .env, not the command line" |
| SF-13 | P3 (local secret exposure) | The relayer key is readable via `docker inspect ulak-icm-relayer` (Config.Env); deploy/access/ictt pass `--private-key <value>` on the command line (visible in `ps` while running) | relayer/run.sh:20; deploy.sh:100,112; access.sh:45; ictt.sh:49,62 | read only (inspect Env was deliberately not printed) | Use `--env-file` with a 0600 file for docker (still visible to `docker inspect`, so accept and document), and a Foundry keystore (`--account`) for scripts; low priority for a testnet demo |
| SF-14 | P3 | ictt.sh `status` exits 1 when TREASURY_ADDRESS is unset; `home` exits silently when USDC decimals ≠ 6 | contracts/script/ictt/ictt.sh:149, :72 | read | `if …; then …; fi`; add a message to the `[[ … == 6 ]]` check |
| SF-15 | P3 | deploy.sh usage prints code lines 52–55; `router` uses `L1_RPC_URL` without `need`; `ow-l1-bytecode` reports a failed local deploy as "MISMATCH" | contracts/script/deploy/deploy.sh:386, :141/147, :337-341 | read | `sed -n '2,50p'`; add `L1_RPC_URL` to `need`; check `$a` is non-empty |
| SF-16 | P2 (ops) | Because the relayer restarts itself every hour (SF-1) and `config.json` is bind-mounted from the `~/Projects/ulak` checkout, any change to that file there (checkout, pull, `deploy.sh ow-relayer-config --broadcast`) goes live within the hour without anyone restarting the relayer | relayer/run.sh:21 | reasoning | Keep the red line (no git operations in `~/Projects/ulak` until after the jury); mention it in relayer/README.md |
| SF-17 | **P0 (submission, cross-ref)** | `node scripts/check-submission.mjs --offline` fails: README "At a glance" still has 31 `TODO` placeholders (track, short description, demo video, pitch deck, network, L1 bonus, tech stack…), and `links.demoVideo` is missing in hackathon.json | README.md:42-50 and onward; hackathon.json `links.demoVideo` | `node scripts/check-submission.mjs --offline` (exit 1, run in the worktree) | Owner: docs phase (§10). Fill the rows; the demo video link is the user's |
| SF-18 | P3 | l1.sh: a stamp in the future (clock change) makes every L1 read sleep until then; a corrupt stamp aborts the caller under `set -u` | relayer/l1.sh:16-20 | E: +1 h stamp → `sleep 3610`; `abc` → "unbound variable" | clamp: `[[ $last =~ ^[0-9]+$ ]] \|\| last=0; (( gap > L1_MIN_GAP )) && gap=$L1_MIN_GAP` |
| SF-19 | P2 (ops) | WS drops and the long restarts line up with Mac sleep/dark-wake; on battery `caffeinate -s` does not keep the Mac awake | relayer/README.md:24, :98 (`caffeinate -s`); pmset log in D.2 | `pmset -g log \| grep -E 'Sleep\|Wake'` around the crash times | During the jury window keep the Mac on AC (or use `caffeinate -dis`), lid open, and keep the watchdog running; check `docker inspect -f '{{.RestartCount}}' ulak-icm-relayer` before the demo |

### Artefacts (scratch, not in the repo)

- Fake server and harness: `/private/tmp/claude-501/s/696323835625/scratchpad/s/fake_rpc.py`,
  `/private/tmp/claude-501/s/696323835625/scratchpad/s/exp_l1.sh`, fake tools in
  `/private/tmp/claude-501/s/696323835625/scratchpad/s/bin/`.
- Sanitized relayer log copy (URLs replaced with `<url>`):
  `/private/tmp/claude-501/s/696323835625/scratchpad/relayer-log-sanitized.txt`.
- icm-relayer v1.8.4 source: `/private/tmp/claude-501/s/696323835625/scratchpad/icm-tar/ava-labs-icm-services-95f33c1/`.
