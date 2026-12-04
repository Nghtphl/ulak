# ICTT checklist: Fuji USDC → native USDC on the Ulak L1

> **Status 2026-12-04:** the live payment path is the one-way bridge (`UlakGateway` → `UlakMinter`), because L1 → C-Chain messages cannot be relayed from this L1 (README §15). This checklist is kept for the ICTT rail on the roadmap (README §13).

Every step needed to run ICTT (`ERC20TokenHome` on Fuji C-Chain, `NativeTokenRemote` on the Ulak L1),
in order, with how to check it. Status is what was read from the chains on **2026-12-04**.
Nothing here sends a transaction; the `ictt.sh` steps are dry runs unless `--broadcast` is given,
and broadcasts need the human's OK.

Sources: [ICTT overview](https://build.avax.network/docs/cross-chain/interchain-token-transfer/overview),
Academy "ERC-20 to Native Token Bridge" (builders-hub `content/academy/avalanche-l1/native-token-bridge/01-erc20-to-native`),
blueprint `blueprints/usdc-gas-l1/GUIDE.md`, Console ICTT wizard source
(`components/toolbox/console/ictt/bridge`), icm-contracts v1.0.9 in `lib/icm-contracts`.

Legend: ✅ done and checked · ❌ missing or broken · ⬜ not started (waits on an earlier step)

## 0. Prerequisites

| # | Item | How to check | Status |
|---|---|---|---|
| 0.1 | Native Minter precompile on in the L1 genesis; deployer is its Admin | `cast call 0x0200…0001 "readAllowList(address)(uint256)" $DEPLOYER_ADDRESS` → 2 | ✅ Admin |
| 0.2 | txAllowList: deployer Admin, every relayer that delivers to the L1 Enabled | `readAllowList` on `0x0200…0002` | ✅ deployer Admin, our relayer Enabled · ⬜ managed relayer (0.8) |
| 0.3 | Deployer has native gas on the L1 | `cast balance` | ✅ 4.4998 |
| 0.4 | TeleporterMessenger `0x253b…5fcf` on both chains | `cast code` | ✅ both. Same 23 selectors, but different bytecode hashes (the L1's is a genesis predeploy of another build). Same message struct, so not expected to matter. |
| 0.5 | TeleporterRegistry on Fuji, version 1 → `0x253b…` | `latestVersion()`, `getAddressFromVersion(1)` on `FUJI_TELEPORTER_REGISTRY` | ✅ `0xF86C…B228`, v1 → `0x253b…` |
| 0.6 | **TeleporterRegistry on the L1** | `L1_TELEPORTER_REGISTRY` in `.env` has code | ❌ **not deployed.** Every TokenRemote needs it. It is also why the Console wizard's Remote step has no registry to offer ("No remotes deployed yet"; the Console asks to "run ICM setup on the destination L1"). Fix: `ictt.sh l1-registry`. |
| 0.7 | **Relayer C-Chain → L1** running (payments, collateral top-ups, test transfer) | `docker inspect ulak-icm-relayer` | ❌ **crash loop**: 752 restarts on 2026-12-04. icm-relayer v1.8.4 catches up missed blocks with `eth_getLogs` over 200 blocks (`MaxBlocksPerRequest = 200`, `vms/evm/subscriber.go`); the public Fuji RPC answers at most 100. Each restart also hit the public RPC again, which got our IP rate-limited (Cloudflare 1015). Stopped. Fix: `"process-missed-blocks": false` in `relayer/config.json` (done in the same commit as this file; not restarted). |
| 0.8 | **Relayer L1 → C-Chain** running (`registerWithHome`, refunds) | — | ❌ **none.** Our relayer cannot reach the L1's managed validator (relayer/README.md "Known problem"). Fix: Builder Console managed testnet relayer at `/console/testnet-infra/icm-relayer` (Builder Hub account; free; Fuji only; **expires after 3 days**). It runs on the same service as the managed nodes. Not yet proven for this L1. |
| 0.9 | Fuji: deployer has AVAX for gas and USDC for collateral (5) + test (0.5) | `cast balance`, `balanceOf` | ✅ 0.12 AVAX, 22 USDC |

## 1. TokenHome on Fuji

| # | Item | How to check | Status |
|---|---|---|---|
| 1.1 | Home token is **Fuji USDC** `0x5425…Bc65` (6 decimals) | `ictt.sh home` constructor args | ⚠️ The Console wizard's optional Token step was used and deployed a **Mock Token "EXMP"** `0x94Faf70CC63058C73b912BDE72228CccD7fE9884` (tx `0xfbdf5a31…786a3`, deployer nonce 2). That is not our token: do not build a home on it. Skip the Token step; the home token is USDC. |
| 1.2 | `ERC20TokenHome(FUJI_TELEPORTER_REGISTRY, deployer, 1, FUJI_USDC, 6)` deployed | `ictt.sh home` | ⬜ dry run OK, 4,264,285 gas |
| 1.3 | `TOKEN_HOME` in `.env`, `NEXT_PUBLIC_TOKEN_HOME` for the frontend | — | ⬜ |

## 2. TokenRemote on the L1

| # | Item | How to check | Status |
|---|---|---|---|
| 2.1 | L1 TeleporterRegistry exists (0.6) | — | ❌ |
| 2.2 | `NativeTokenRemote(settings, "USDC", INITIAL_RESERVE_IMBALANCE, 0)`; settings = L1 registry, manager, min version 1, home chain = Fuji C-Chain ID, home = `TOKEN_HOME`, token decimals 6 | `ictt.sh remote` | ⬜ |
| 2.3 | `INITIAL_RESERVE_IMBALANCE` equals the genesis native supply and is **not 0** | `.env` | ✅ 5e18. The constructor reverts on 0 (`NativeTokenRemoteUpgradeable.sol:171`). The Academy page says 0 is fine; that is wrong for v1.0.9. |
| 2.4 | `NATIVE_TOKEN_REMOTE` in `.env`, `NEXT_PUBLIC_NATIVE_TOKEN_REMOTE` | — | ⬜ |

## 3. Mint permission

| # | Item | How to check | Status |
|---|---|---|---|
| 3.1 | `nativeMinter.setEnabled(NATIVE_TOKEN_REMOTE)`, signed by the Native Minter Admin (the deployer) | `ictt.sh allow-mint`; `readAllowList(remote)` → 1 | ⬜ |
| 3.2 | No one else can mint. The bridge's backing assumes only the remote mints; the deployer is Admin and can mint too | `readAllowList` | ⚠️ open decision: keep the deployer as Admin, or hand it off after 3.1 |

## 4. Register the remote with the home (L1 → C-Chain message)

| # | Item | How to check | Status |
|---|---|---|---|
| 4.1 | L1 → C relayer running (0.8) | — | ❌ |
| 4.2 | `NativeTokenRemote.registerWithHome((0x0, 0))` on the L1 | `ictt.sh register` | ⬜ |
| 4.3 | Delivered: on Fuji, `getRemoteTokenTransferrerSettings(L1 chain ID, remote).registered == true` | `ictt.sh status` | ⬜ |

## 5. Collateral

| # | Item | How to check | Status |
|---|---|---|---|
| 5.1 | `collateralNeeded` = 5e18 / 1e12 = 5 USDC | `getRemoteTokenTransferrerSettings` | ⬜ |
| 5.2 | `approve` + `addCollateral(L1 chain ID, remote, 5e6)`; `CollateralAdded` with `remaining 0` | `ictt.sh collateral` | ⬜ |

## 6. Test transfer

| # | Item | How to check | Status |
|---|---|---|---|
| 6.1 | C → L1 relayer running (0.7) | — | ❌ |
| 6.2 | `send` 0.5 USDC to `TREASURY_ADDRESS` on the L1 → +5e17 native | `ictt.sh test-transfer` | ⬜ |
| 6.3 | Optional: send some back L1 → C (needs 0.8) | — | ⬜ |

## 7. Wire up Ulak

| # | Item | Status |
|---|---|---|
| 7.1 | `deploy.sh` (KycGate, InvoiceBook, PayRouter with `TOKEN_HOME`, `NATIVE_TOKEN_REMOTE`) | ⬜ |
| 7.2 | Every deployment in README §3.1 and `hackathon.json` → `deployments` | ⬜ |
| 7.3 | `BRIDGE_MODE=ictt`, frontend `NEXT_PUBLIC_*` addresses | ⬜ |
| 7.4 | README: the managed relayer expires after 3 days; refunds (L1 → C) wait in the queue until a new one runs | ⬜ |

## Order that unblocks the rest

1. Fix and restart our relayer (0.7). 2. Create the managed relayer, fund it, allowlist it (0.8, 0.2).
3. `l1-registry` (0.6). 4. `home` (1.2). 5. `remote` (2.2). 6. `allow-mint` (3.1).
7. `register` and wait for 4.3. Do not go on until it is `true`. 8. `collateral`. 9. `test-transfer`.

Optional de-risk before step 3: once the managed relayer runs, send one plain Teleporter message from
the L1 to Fuji and check `messageReceived(id)` on Fuji. If it never arrives, nothing else is deployed for nothing.
