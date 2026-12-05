# Contracts deep run (son_rotus, Phase 1): Aderyn, Gambit mutation testing, Halmos

Status: in progress (skeleton). Scope: the four deployed contracts in `contracts/src`
(`UlakGateway`, `UlakMinter`, `InvoiceBook`, `KycGate`); `PayRouter` (not deployed) only where a tool reports it.
All runs used a scratch copy of `contracts/` (`rsync --exclude out --exclude cache`). Nothing in
`contracts/` was changed, no chain transaction was sent, and fork tests used only the local proxy
(`127.0.0.1:8645`) at the pinned Fuji block 62,048,439, which the Foundry RPC cache already held.

## 1. Tools

| Tool | Version | Source and verification | How it was run | Notes |
|---|---|---|---|---|
| Aderyn | 0.6.8 | github.com/Cyfrin/aderyn, GPL-3.0, Cyfrin org. The repo is **archived** ("Retired and no longer maintained"). The release installer only prints that downloads were withdrawn, and v0.6.8 has no binary assets. `source.tar.gz` sha256 `2d4afdb52bae30f8488e5d9470a281d284c0b286455b61b474e6c2e7dafe343a` matches the published `.sha256`. | Built from that source with cargo into the scratch dir (`CARGO_HOME` and target in scratch), using its pinned `nightly-2025-09-20`. That toolchain was auto-installed by rustup and **uninstalled again afterwards**. `aderyn . -s src` | 88 detectors, 7 source units, 721 SLOC |
| Certora Gambit | v1.0.6 (latest release, 2025-05-08) | github.com/Certora/gambit, MIT, Certora org. Release binary `gambit-macos-v1.0.6` (universal Mach-O), sha256 `cf8b48e9dad8d10fa2ea7c5a4497fa3eda17eac2d77c653c2699872484aa1a01`. The release publishes no digest. | Scratch dir only. solc 0.8.25 (Foundry svm), shanghai, optimizer, the foundry.toml remappings. | |
| Halmos | 0.3.3 | github.com/a16z/halmos, AGPL-3.0, a16z org. Official image `ghcr.io/a16z/halmos:0.3.3` (documented in the README; digest `sha256:de74af2e…fe4ba5`, linux/amd64, run under emulation). The system Python is 3.9, and Halmos needs 3.11 or newer. | `docker run` with the scratch project piped in via tar (no bind mount). The image includes forge 1.2.3. | |
| Foundry | 1.5.1-stable | already installed (TOOLS.md) | mutant test runs | |
