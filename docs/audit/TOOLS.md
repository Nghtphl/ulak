# son_rotus · Tools

Every tool used in this pass, where it comes from, and whether it is installed or temporary.

## Already installed (§4 "serbest")
| Tool | Version | Use |
|---|---|---|
| Foundry (forge, cast, anvil) | 1.5.1-stable | contract tests, coverage, fork tests, chain reads |
| Slither | 0.11.4 | static analysis |
| Node.js / npm | 24.12.0 | frontend, test suite |
| Docker | (Docker Desktop) | relayer (read only: `docker ps/logs/inspect`), official tool images |
| gh | homebrew | ava-labs source (icm-services v1.8.4) |
| Avalanche MCP server | `.mcp.json` of the repo | Avalanche docs |
| Playwright browsers | chromium-1255 cached; firefox-1572, webkit-2388 installed with `npx playwright install` | UI matrix |

## Skills and plugins already loaded in the session
ui-ux-behaves (review, walkthrough, copy-check, audit), frontend-design, building-secure-contracts (Trail of Bits: audit-prep, secure-workflow, token-integration), entry-point-analyzer (Trail of Bits), property-based-testing, openzeppelin-skills, code-review, security-review, simplify, vercel:*.

## Test-only packages (separate package `e2e/`, not in the frontend build; D-05)
| Package | Version (pinned) | Publisher / license | Why |
|---|---|---|---|
| @playwright/test | 1.65.2 | Microsoft, Apache-2.0 (github.com/microsoft/playwright) | browser matrix |
| @axe-core/playwright | 4.14.1 | Deque Systems, MPL-2.0 | WCAG 2.2 A/AA checks |
| viem | 2.58.10 (same as frontend) | wevm, MIT | test wallet (EIP-1193 shim signing on the Node side), invariant reads |

Installed with `npm install --ignore-scripts`.

## Own helpers (committed under `e2e/`)
- `e2e/rpc-proxy.mjs`: JSON-RPC record/replay proxy with a per-upstream rate limit (D-04).
- `e2e/scripts/invariants.mjs`: read-only chain invariants.

## Temporary tools (npx / official docker image, not added to any package.json)
| Tool | Source checked | Status |
|---|---|---|
| Lighthouse 13.7.0 (`npx lighthouse@13.7.0`) | npm, Google (GoogleChrome/lighthouse), Apache-2.0 | used for the performance/a11y/SEO baseline and the after run; nothing installed |
| ShellCheck 0.12.0 (`koalaman/shellcheck:stable`, digest `sha256:c9a9cafa…c1cc00f`) | Docker Hub, ShellCheck author, GPL-3.0 | lint of relayer/ and scripts/ (inv-scripts.md) |
| Aderyn 0.6.8 | github.com/Cyfrin/aderyn (Cyfrin), GPL-3.0; repository archived, binaries withdrawn, so built from the checksum-verified source tarball (hash in contracts-deep.md §1) | static analysis, scratch copy only |
| Certora Gambit v1.0.6 | github.com/Certora/gambit (Certora), MIT; release binary, sha256 in contracts-deep.md §1 | mutation testing, scratch copy only |
| Halmos 0.3.3 (`ghcr.io/a16z/halmos:0.3.3`) | a16z, AGPL-3.0, official image named in its README; 2.6 GB image removed afterwards | symbolic checks, scratch copy only |

Nothing was added to `frontend/package.json` or `contracts/` dependencies. The new contract and
Halmos tests are source files under `contracts/test/` only. `scripts/check-submission.mjs` was edited
(RPC pacing, SF-7).
