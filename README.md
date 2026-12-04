<!--
╔══════════════════════════════════════════════════════════════════════════╗
  DEFI HACKATHON TEMPLATE · 4Vision × Team1 Türkiye · Avalanche

  How to use it:
  1. Fork https://github.com/Zireaelst/defi-hackathon-template (fork, do not
     "Use this template": the jury links your project to the event through
     the fork). Rename the fork to your project's name if you like.
  2. Build your project in the fork from kickoff, 2 Dec 2026 19:00 Istanbul.
     No code from before kickoff and no existing projects; the oldest
     project commit and every deployment must be after kickoff.
  3. Fill in every section of this README and hackathon.json. Replace each
     "TODO" with real content. A section that does not apply gets "N/A" plus
     one line saying why.
  4. Before you submit: no "TODO" may be left in this file, and every
     contract and transaction you list must be found on chain. Check with:
       node scripts/check-submission.mjs
  5. Delete this comment block and the participant notice below.

  The jury reads this README first and often only this README. If something
  is not written here, assume the jury will not know it.
  A filled-in example lives in docs/EXAMPLE_README.md.
╚══════════════════════════════════════════════════════════════════════════╝
-->

# Ulak

**Alıcı tek bir imza atar, ödemeyi Ulak ulaştırır.**

<!-- Optional: a logo or a hero screenshot. Put images in docs/assets/. -->
<!-- ![Screenshot](docs/assets/hero.png) -->

---

## 1. At a glance

<!-- The jury reads this table first. Every row is required unless it says optional. Use full URLs. -->

| | |
|---|---|
| **Event** | DeFi Hackathon · 4Vision × Team1 Türkiye · 2–5 Dec 2026 · Arkhaus İstanbul |
| **Challenge / track** | TODO: Trading & Liquidity / Lending & Yield / Payments & Stablecoins / DeFi Infrastructure & Risk / Real-World Assets / Tokenization |
| **Short description** | TODO: 2 to 3 sentences. The problem, what you built, why it matters. |
| **Repository** | https://github.com/Nghtphl/ulak |
| **Live demo** | TODO: URL of the deployed frontend that talks to your contracts (required; Vercel or similar, not localhost, not a tunnel) |
| **Demo video** | TODO: 2.5 minutes at most (YouTube, Loom, Drive with public access) |
| **Pitch deck** | TODO: link with public access, or "N/A" (optional) |
| **Network** | TODO: Avalanche Fuji (43113) / Avalanche C-Chain (43114) / own Avalanche L1 (name, chain ID) |
| **L1 bonus claimed** | TODO: Yes / No. If yes, fill in section 3.3 |
| **Tech stack** | TODO: one line, e.g. Solidity, Foundry, Next.js, viem, Chainlink |
| **Team** | TODO: names, linked to the [Team](#14-team) section |
| **Status** | TODO: Working end to end / Partially working / Prototype with mocked parts |

## 2. Event partner technologies

<!--
Avalanche is the partner of this event, and Avalanche Integration is 20% of
the score. Describe the feature that relies on it, not just "we deployed on
Avalanche". A project that would work the same on any EVM chain scores in the
middle; that is fine if it is true. DT Cloud and Boundless support the event;
list them if you used them.
-->

**Partner(s) of this event:** Avalanche (main). DT Cloud and Boundless (supporters).

**Did you use the partner's products?** TODO: Yes / No. If no, one line on why.

**What Avalanche does in this product:** TODO: the feature that relies on it.

**What you would lose on another EVM chain:** TODO: one or two concrete points, or "Nothing specific; we chose it because …".

| Partner | Product | What it does in your project | How central is it? |
|---|---|---|---|
| Avalanche | ICTT (`ERC20TokenHome` on C-Chain → `NativeTokenRemote` on the L1), `sendAndCall` | `PayRouter` bridges each payment with `sendAndCall`; `InvoiceBook` implements `INativeSendAndCallReceiver.receiveTokens` and checks the source chain, TokenHome and router; refunds go back to C-Chain with `NativeTokenRemote.send` | Core |
| Avalanche | TODO: e.g. C-Chain, own L1, ICM, ICTT, Builder Console, Avalanche MCP | TODO: the feature that relies on it | TODO: Core (the project does not work without it) / Supporting / Minor |
| TODO | TODO | TODO | TODO |

**Bonus tasks attempted:** TODO: "L1 bonus" (details in section 3.3), or "None".

## 3. Onchain deployments

<!--
Every contract the product uses and every transaction the demo shows, also
listed in hackathon.json. scripts/check-submission.mjs checks each address for
code, each deploy transaction for its date, each demo transaction for success,
and the explorer for verified source. If your project deploys nothing, write
"N/A" and one line on why (expect a low Avalanche Integration score).
-->

### 3.1 Contracts

| Network | Contract / purpose | Address | Explorer link | Verified source |
|---|---|---|---|---|
| Avalanche Fuji (43113) | **UlakGateway**: takes the buyer's one EIP-3009 USDC signature, locks the USDC, sends the payment to the L1 over Teleporter | `0x16A5dB1BAF6Bf30e6B242Bef6E4F35C5C11cEA74` | [Snowtrace](https://testnet.snowtrace.io/address/0x16A5dB1BAF6Bf30e6B242Bef6E4F35C5C11cEA74) | Yes (Routescan) |
| Ulak L1 (362699) | **UlakMinter**: accepts messages from UlakGateway only, mints the same amount of native USDC-gas and pays the invoice in the same call | `0x80c3f22d43D517b4F69753E65fc0D054672EbBE2` | [Builder Hub](https://build.avax.network/explorer/fuji/362699/address/0x80c3f22d43D517b4F69753E65fc0D054672EbBE2)¹ | No verifier for this L1² |
| Ulak L1 (362699) | **InvoiceBook** (`Rail.Minter`): invoices, partial payments, seller balances, refund queue | `0xBfC7f59bc16d70E5E964d3Bfba8AAa20D8099092` | [Builder Hub](https://build.avax.network/explorer/fuji/362699/address/0xBfC7f59bc16d70E5E964d3Bfba8AAa20D8099092)¹ | No verifier for this L1² |
| Ulak L1 (362699) | **KycGate**: KYC-approved sellers and buyers | `0x2462d44976860B1ab93584E05B328968D9536147` | [Builder Hub](https://build.avax.network/explorer/fuji/362699/address/0x2462d44976860B1ab93584E05B328968D9536147)¹ | No verifier for this L1² |

Avalanche's own contracts we call (not ours): TeleporterMessenger v1 `0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf` on both chains, Circle USDC `0x5425890298aed601595a70AB815c96711a31Bc65` on Fuji.

¹ Chain 362699 is not in Builder Hub's chain catalog, so its explorer pages open only for visitors who added the L1 in Builder Console. Anyone can read the same data with `cast receipt <tx> --rpc-url {L1 RPC from §3.3}`.
² The Builder Hub verifier only accepts catalogued chains. Instead, `contracts/script/deploy/deploy.sh ow-l1-bytecode` deploys the same sources with the same constructor arguments on a local anvil and compares the runtime code: all three match.

### 3.2 Transactions the demo shows

One real payment, end to end, on 2026-12-04 (UTC). Invoice 1 for 1.00 USDC, paid in two parts.

| What happens | Network | Explorer link |
|---|---|---|
| Seller creates a 1.00 USDC invoice | Ulak L1 | [`0xabd57492…`](https://build.avax.network/explorer/fuji/362699/tx/0xabd57492a1cd9dca734f3821ec16e4274a5867b951bfaf4e12b73780d74e0433) |
| Buyer signs 0.60 USDC once; the platform submits it, UlakGateway locks it and sends Teleporter message `0x5e2905e0…` | Fuji | [`0xc942b9ec…`](https://testnet.snowtrace.io/tx/0xc942b9ecb32e9c47ff89c7ba858199bc386ac371499a4e06fe29116f94985911) |
| Our relayer delivers it ~4 s later: UlakMinter mints 0.60, InvoiceBook marks the invoice **Partial** | Ulak L1 | [`0xb2cb07cd…`](https://build.avax.network/explorer/fuji/362699/tx/0xb2cb07cd29e012902dfb655a6eb1e5ff24a262e9113c6138f9b1de6950839b66) |
| Buyer signs the remaining 0.40 USDC; UlakGateway locks it and sends message `0x5179def9…` | Fuji | [`0x5066af0f…`](https://testnet.snowtrace.io/tx/0x5066af0fffcd94a3f6324f3739d55e1a6a970d53e470213a0a1a60ca2008b052) |
| Relayer delivers it: invoice **Paid**, seller credited 1.00 USDC on the L1 | Ulak L1 | [`0x84ed5f1e…`](https://build.avax.network/explorer/fuji/362699/tx/0x84ed5f1e5e7b8641a90777f97613db3e24e5089bae9933ca3f8a90928e2b2524) |
| Setup: operator locks 4.999947 USDC on C-Chain to back the L1 supply that existed before the bridge | Fuji | [`0x24bf9cae…`](https://testnet.snowtrace.io/tx/0x24bf9cae6b2999b2f21b5ee09b2b59b23f25ff534539e55a24ac9e51647a0f98) |
| Setup: UlakMinter allowed to mint (nativeMinter `setEnabled`) | Ulak L1 | [`0x95811eea…`](https://build.avax.network/explorer/fuji/362699/tx/0x95811eea53ec82da51bb7402a69d8f9ec0f3b7629a2cea0e47f04550a24d7797) |

After the demo: `UlakGateway.totalPaidUsdc6` = `UlakMinter.totalMintedUsdc6` = 1,000,000, and the USDC locked on C-Chain (5,999,947 usdc6 × 1e12) covers the whole spendable L1 supply (5,999,946,704,999,946,705 wei). `deploy.sh ow-status` and `ow-collateral` print these numbers live.

### 3.3 Own Avalanche L1

| | |
|---|---|
| **Name / chain ID** | Ulak, EVM chain ID 362699, blockchain ID `Aa4ibAsZfzrEXtDa13xEYiF7PA4iAZd5ARb16jrjixTxGvjBk`, subnet `2trTwiC4SQFZd9mNEr3juqUSzkC1y73qEWqSPMQjHnFejoQ6CP` (Fuji) |
| **RPC URL** | `https://managed-nodes.avax.network/ext/bc/Aa4ibAsZfzrEXtDa13xEYiF7PA4iAZd5ARb16jrjixTxGvjBk/rpc` |
| **Explorer** | [Builder Hub](https://build.avax.network/explorer/fuji/362699) (see note ¹ above) |
| **Gas token, validators, allowlists** | Native coin = USDC (18 decimals), minted only by UlakMinter against USDC locked on C-Chain. One validator (Builder Console managed node, weight 100), validator manager on Fuji C-Chain. Precompiles: txAllowList (only allowlisted addresses send transactions), nativeMinter, rewardManager (fees go to the treasury), Warp (`requirePrimaryNetworkSigners: true`) |
| **Why not C-Chain** | (1) Permissioned access: txAllowList lets only KYC-approved sellers and our relayer transact. (2) USDC as gas: nativeMinter mints the native coin 1:1 against USDC locked on C-Chain, so sellers are paid and pay fees in the same dollars and never need AVAX. (3) Fees go to the project treasury through rewardManager instead of being burned. |

## 4. Built at the event

<!--
The project starts at kickoff (2 Dec 2026, 19:00 Istanbul). Code written
before kickoff and existing projects are not accepted; the oldest project
commit and every deployment must be after kickoff, and the judge tool checks.
An idea you had earlier is fine. Open-source libraries, frameworks and
starter kits are fine; list them. AI use is unlimited; say how you used it.
-->

- **First commit of the project:** 2026-12-04 01:41:56 +03:00 (`da0d316`), after kickoff. The three earlier commits are the template's own.
- **Open-source libraries / starter kits:** [Foundry](https://github.com/foundry-rs/foundry) (`forge init`), [forge-std](https://github.com/foundry-rs/forge-std) v1.17.0, [OpenZeppelin Contracts](https://github.com/OpenZeppelin/openzeppelin-contracts) v5.7.0 (Ownable2Step, ReentrancyGuard, SafeERC20, SafeCast). [ava-labs/icm-contracts](https://github.com/ava-labs/icm-contracts) `v1.0.9` (`dac6598`, its latest release; the repo is now archived) as a submodule: ICTT interfaces for our contracts, and the unmodified `ERC20TokenHome`, `NativeTokenRemote` and `TeleporterRegistry` we deploy. It is under the Ava Labs Ecosystem License (`contracts/lib/icm-contracts/LICENSE`); the rest of this repo is MIT.
- **How you used AI:** Claude Code (Opus and Sonnet) with the Avalanche MCP server: smart contracts, Foundry tests, deploy and ICTT scripts, relayer setup, frontend, documentation. A second Claude Code session in read-only mode did independent security reviews of the contracts. Claude (chat) helped with research (Avalanche docs, Builder Console and avalanchego source), architecture decisions, review and the demo script.

---

## 5. Problem

TODO: Who has this problem, how they deal with it today, and why that is not good enough. Concrete beats general: one real scenario is better than three abstract claims.

## 6. Solution

TODO: What you built and how it solves the problem. Describe the user's path through the product step by step.

1. TODO: The user does …
2. TODO: The contract / system does …
3. TODO: The result is …

**What makes it different:** TODO: one or two points that set this apart from existing protocols.

**Business model:** TODO: who pays, for what, how much.

## 7. Demo

<!-- Screenshots or GIFs of the real product. Put the files in docs/assets/. -->

TODO: Screenshots of the key screens.

<!-- ![Main screen](docs/assets/screenshot-1.png) -->

**How to try it:** TODO: "do X - see Y" steps a judge can finish in under two minutes, plus any test wallet, faucet link or sample input they need. Never put real secrets or private keys here.

## 8. Architecture

<!--
Edit the diagram below (GitHub renders Mermaid). Show the real components
and the real data flow: frontend, wallet, contracts, oracles, backend or
indexer, AI model calls, other protocols.
-->

```mermaid
flowchart LR
    User([User]) --> Frontend[TODO: Frontend]
    Frontend --> Wallet[TODO: Wallet]
    Wallet --> Contracts[(TODO: Contracts on Fuji / L1)]
    Contracts --> Oracle[TODO: Oracle / price feed]
    Frontend --> Backend[TODO: Backend / indexer, if any]
```

**Components**

| Component | Responsibility | Tech |
|---|---|---|
| TODO | TODO | TODO |

**Key flows:** TODO: walk through the most important transaction end to end, e.g. "When the user deposits, the vault reads the price from X, mints shares and …"

**Design decisions:** TODO: the two or three choices that shaped the system and why you made them.

### 8.1 Security and risks

<!--
Technical Execution & Security is 25% of the score. For each risk: does it
apply, how is it handled, which test covers it. "N/A" plus a reason is a
valid answer; an empty row is not.
-->

| Risk | Applies? | How it is handled | Test |
|---|---|---|---|
| Reentrancy | Yes: `withdraw` and `refund` send value; `receiveTokens` and `payErc20` take it | `nonReentrant` on every function that moves funds; state is written before the external call (checks-effects-interactions); sellers are paid by pull (`withdraw`), never inside `receiveTokens` | `test_Reentrancy_WithdrawCannotBeReentered`, `test_Reentrancy_ReceiveTokensCannotBeReenteredFromWithdraw` |
| Oracle manipulation / stale prices | No | No prices are used: USDC is paid and settled as USDC (6 decimals on C-Chain, native 18 decimals on the L1, fixed 1e12 scale) | N/A |
| Liquidation / insolvency / bad debt | Partly: `InvoiceBook` holds buyers' and sellers' money | No lending. Every unit received is either credited to the invoice's seller or queued for refund; `InvoiceBook` balance is always at least seller credit + pending refunds (exactly equal unless someone force-sends native coin) | `testFuzz_PaymentsConserveFunds`, `_assertSolvent` in `InvoiceBook.t.sol` |
| Access control (admin, upgrade, pause) | Yes | No upgradeability. `Ownable2Step` owner on `KycGate` (approve accounts), `InvoiceBook` (set router once, operators, refund gas) and `PayRouter` (gas limits). Refunds only by operators. `receiveTokens` only from the configured NativeTokenRemote, source blockchain ID, TokenHome and PayRouter | `test_RevertWhen_CallerIsNotRemote`, `test_RevertWhen_WrongSourceChain`, `test_RevertWhen_WrongTokenHome`, `test_RevertWhen_WrongRouter`, `test_RevertWhen_RefundByNonOperator`, `test_RevertWhen_SetPayRouterTwice`, `test_RevertWhen_AdminByNonOwner` |
| Decimals and rounding | Yes: 6-decimal USDC ↔ 18-decimal native | Accounting in 6 decimals (`amountUsdc6`). In: `msg.value / 1e12`, rejecting non-multiples. Out: always `amountUsdc6 * 1e12`, so bridging back leaves no remainder | `test_Decimals_NativeInIsScaledDownTo6`, `test_Decimals_WithdrawPaysExactly1e12PerUnit`, `test_RevertWhen_ValueNotWholeUsdcUnit`, `test_Refund_BridgesBackToBuyerOnCChain` |
| Front-running / MEV | Yes: the buyer's signature is visible in the mempool | The EIP-3009 nonce is `payNonce(invoice, seller, amount, salt, L1, remote, book, router)` (the salt lets a buyer pay the same amount twice); a copied signature cannot be pointed at another invoice, seller, amount or destination, only the payee (router) can redeem it, and it works once. Front-running `pay` with the same arguments makes the payment the buyer asked for | `PayRouter.fork.t.sol` (real Fuji USDC): `test_Fork_RevertWhen_SomeoneElseRedeemsSignature`, `test_Fork_RevertWhen_InvoiceOrSellerSwapped`, `test_Fork_RevertWhen_SignatureReplayed`, `test_Fork_RevertWhen_AmountChanged` |
| First-depositor / share inflation (vaults) | No | No vault or shares | N/A |
| Trust assumption: `TREASURY_L1` | Yes | `TREASURY_L1` is the ICTT `fallbackRecipient`: if `receiveTokens` reverts (e.g. out of gas), the remote sends the payment there with `sendValue`. It must be an EOA (or a contract that accepts native coin), otherwise the delivery reverts and the message has to be retried. It is a platform EOA on the txAllowList; such payments are matched by hand from `CallFailed` and the source tx and refunded | Deployment check: no code at `TREASURY_ADDRESS` |
| Unbacked minting on the L1 (nativeMinter admin) | Yes | The L1 owner key is Admin of the nativeMinter precompile, so it can enable any address to mint native USDC with no collateral on C-Chain, or mint directly. Only `NativeTokenRemote` should mint. **Proposal:** after `setEnabled(NativeTokenRemote)`, drop the owner's role (`setNone(owner)` on `0x0200…0001`, or move Admin to a multisig) so nobody can mint outside ICTT; if we keep the role for the demo, say so here and in section 13. Status: TODO, decided at ICTT setup | Check on chain: `readAllowList` on `0x0200…0001` for the owner and the remote |
| Business errors inside the bridge call | Yes | `receiveTokens` reverts only on source checks. Unverified buyer, unknown/paid/cancelled invoice, wrong seller and overpayment go to a refund queue, because a revert would send the money to the fallback address without saying whose it is | `test_UnverifiedBuyer_QueuesFullAmount`, `test_PaidInvoice_QueuesRefund`, `test_CancelledInvoice_QueuesRefund`, `test_WrongSeller_QueuesRefund`, `test_UnissuedInvoiceWithZeroSeller_QueuesRefund`, `test_Overpayment_QueuesExcess`, `test_ViaRemote_RevertGoesToFallbackRecipient` |

**Static analysis:** Slither 0.11.4 (`slither . --filter-paths 'lib/|test/'` from `contracts/`, 100 detectors): 14 results, all informational. 1 fixed: `PayRouterSet` now indexes its address (`unindexed-event-address`). 13 kept on purpose: `naming-convention` on immutables written in UPPER_CASE (`USDC`, `TOKEN_HOME`, `KYC`, ...) and on `IFiatTokenV2.DOMAIN_SEPARATOR()`, whose name is fixed by EIP-2612/EIP-3009. No medium or high results.

## 9. Tech stack

| Layer | Technology | Why this choice |
|---|---|---|
| Contracts | Solidity 0.8.25 (EVM shanghai), Foundry, OpenZeppelin 5.7.0 | Same compiler and EVM target as icm-contracts v1.0.9, whose ICTT interfaces we implement; shanghai runs on both C-Chain and the L1 |
| Frontend | TODO | TODO |
| Backend / indexing | TODO | TODO |
| Oracles / data | TODO | TODO |
| AI / ML | TODO: model, provider, framework, or "N/A" | TODO |
| Blockchain | TODO: network, language, tooling | TODO |

## 10. AI and agents

<!-- If your project has no AI component, write "N/A". -->

- **Model(s) and provider:** TODO
- **What the AI decides on its own:** TODO: which decisions the agent takes without a human, and which still need one.
- **Tools / onchain actions available to the agent:** TODO, with their limits (spending caps, allowlists, session keys).
- **Agent loop:** TODO: how it observes, decides and acts, and how often.
- **Guardrails:** TODO: limits, validations, human approval steps, what happens when the model is wrong.

## 11. Getting started

<!--
Never put real API keys, private keys, seed phrases or passwords anywhere in
this repo. Name the services someone needs an account for; they bring their own.
-->

**Prerequisites:** Node.js 22+ and npm (frontend), Foundry 1.5+ (contracts), Docker (only for the ICM relayer), and a wallet with Fuji test AVAX from https://build.avax.network/console/primary-network/faucet.

```bash
git clone --recurse-submodules https://github.com/Nghtphl/ulak.git
cd ulak
cp .env.example .env   # then add your own keys (contracts, scripts, relayer)
cd contracts && forge build && cd ..
cd frontend && npm ci && cp .env.example .env.local && npm run dev   # http://localhost:3000
```

**Environment variables:** variable names and what they are for. Values stay in your own `.env`, which is never committed.

| Variable | Required | What it is for |
|---|---|---|
| `FUJI_RPC_URL` | Yes | Fuji RPC endpoint |
| `PRIVATE_KEY` | Only to deploy | Fuji-only deployer key |
| `DEPLOYER_ADDRESS` | No | Public address of `PRIVATE_KEY`, used by scripts and `cast` checks |
| `FUJI_C_BLOCKCHAIN_ID_HEX` | For ICTT setup | Fuji C-Chain blockchain ID (bytes32), the ICTT home chain |
| `FUJI_USDC` | For ICTT setup | Circle USDC on Fuji, the token bridged to the L1 |
| `FUJI_TELEPORTER_REGISTRY` | For ICTT setup | TeleporterRegistry on Fuji C-Chain |
| `TELEPORTER_MESSENGER` | For ICTT setup | TeleporterMessenger v1, same address on every chain |
| `L1_RPC_URL` / `L1_WS_URL` | For L1 steps | Ulak L1 RPC and WebSocket endpoints |
| `L1_CHAIN_ID` | For L1 steps | Ulak L1 EVM chain ID |
| `L1_BLOCKCHAIN_ID` / `L1_BLOCKCHAIN_ID_HEX` | For L1 steps | Ulak L1 blockchain ID in cb58 and as bytes32 (used by ICTT and the payment nonce) |
| `L1_SUBNET_ID` | No | Ulak L1 subnet ID (P-Chain lookups) |
| `VALIDATOR_MANAGER` | No | Validator Manager contract of the L1 |
| `L1_OWNER_ADDRESS` / `L1_OWNER_PRIVATE_KEY` | Only if the L1 owner is not the deployer | Precompile admin on the L1 |
| `TREASURY_ADDRESS` / `TREASURY_PRIVATE_KEY` | Address yes, key only to move treasury funds | L1 fee recipient (RewardManager) and ICTT fallback recipient |
| `RELAYER_ADDRESS` / `RELAYER_PRIVATE_KEY` | For the ICM relayer | Key used only by our icm-relayer (`relayer/run.sh` passes it as `ACCOUNT_PRIVATE_KEY`); funded with native coin on the L1 (txAllowList Enabled) and AVAX on Fuji |
| `PLATFORM_ADDRESS` / `PLATFORM_PRIVATE_KEY` | For gasless payments | Fuji-only key that submits `PayRouter.pay` for buyers; holds a small AVAX balance; lives in Vercel as a secret env var. One `pay` is about 351,000 gas (`PayRouterGasForkTest`) |
| `INITIAL_RESERVE_IMBALANCE` | For ICTT setup | Unbacked native supply the remote declares (18 decimals); the home asks for the same amount of USDC as collateral |
| `TOKEN_HOME` / `L1_TELEPORTER_REGISTRY` / `NATIVE_TOKEN_REMOTE` | Filled in during ICTT setup | Addresses created by `contracts/script/ictt/ictt.sh` |
| `KYC_GATE` / `INVOICE_BOOK` / `PAY_ROUTER` | Filled in during deploy | Addresses created by `contracts/script/deploy/deploy.sh` |
| `BRIDGE_MODE` | No (default `ictt`) | `ictt`: two-way relaying, the refund operator is set. `oneway`: only Fuji → L1 is relayed, no operator, refunds stay queued |
| `OPERATOR_ADDRESS` | No (default the L1 owner) | Address allowed to send queued refunds; must be on the L1 txAllowList |
| `KYC_VERIFIED` | For `deploy.sh kyc-batch` | Comma-separated addresses to mark verified in `KycGate` |
| `REFUND_REQUIRED_GAS` | No (default 250,000) | Teleporter gas for a refund delivered on C-Chain |
| `ROUTESCAN_API_KEY` | For `deploy.sh verify` | Key for source verification on testnet.snowtrace.io |

**Tests:** from `contracts/` (after `git submodule update --init --recursive`):

```bash
forge test                      # unit tests + Fuji fork test (uses FUJI_RPC_URL, falls back to the public RPC)
forge test --isolate --match-contract 'ReceiveTokensGasTest|RemoteDeliveryGasTest' -vv   # ICTT gas sizing: recipientGasLimit 162,000, requiredGasLimit 310,000
forge test --isolate --match-contract PayRouterGasForkTest -vv   # gas of one PayRouter.pay on Fuji (real ERC20TokenHome + Teleporter)
FOUNDRY_PROFILE=ci forge test   # fuzz 10,000 runs, invariants 512 runs x depth 500 (about 2 minutes)
forge coverage --report summary --no-match-coverage '(test|script|lib)/' --no-match-test 'test_Gas_'
```

They cover every function that moves funds, including the failure paths: `InvoiceBook` (native rail; the ERC-20 rail is kept for the C-Chain fallback plan and has no router today; refunds, withdraw), `PayRouter` (against the real Fuji USDC in a fork) and `KycGate`. Line, statement, branch and function coverage of `src/` is 100%. On top of the unit tests:

- **Invariants** (`InvoiceBook.invariant.t.sol`): random create/cancel/pay/withdraw/refund/KYC sequences keep the balance equal to seller credit plus pending refunds, paid ≤ amount, no payment on a Paid/Cancelled/unknown invoice, and every refund sent at most once.
- **ICTT integration** (`IcttIntegration.fork.t.sol`): the real icm-contracts `ERC20TokenHome` and `NativeTokenRemote` with the real Fuji USDC (Teleporter, Warp and nativeMinter mocked): register, collateral, pay, delivery to `InvoiceBook`, refund back to the buyer's USDC, and the `TREASURY_L1` fallback.
- **Events** (`InvoiceBookEvents.t.sol`): every field of the events the CSV export reads.
- **Cross-language vectors** (`test/vectors/pay-vectors.json`, written by `PayVectors.fork.t.sol`): `payNonce`, the Fuji USDC domain separator, the EIP-712 digest and a signature. The frontend must reproduce them; `cast wallet sign` already does.
- **Smart contract wallets:** a buyer that is an ERC-1271 wallet can pay (`test_Fork_Erc1271WalletBuyer`); FiatToken v2.2 checks contract signers with `isValidSignature`. The wallet must already be deployed (no ERC-6492).

### Frontend (`frontend/`)

Next.js 16.5 (App Router, TypeScript, Tailwind), wagmi 3 + viem 2 with injected wallets only (MetaMask, Core; no WalletConnect). Versions are pinned in `frontend/package.json`.

```bash
cd frontend
npm ci
npm test            # vitest: payment vectors, amount parsing, /api/pay, journey, CSV, bridge decoding
npm run typecheck
npm run build
npm run abi         # regenerate src/abi from the Foundry build (needs forge; output is committed)
```

Environment variables are listed in `frontend/.env.example`. Public ones (`NEXT_PUBLIC_*`) are inlined into the browser bundle at build time; the only secret is `PLATFORM_PRIVATE_KEY`, read by `/api/pay` on the server (`src/server/platform.ts`, guarded by `server-only`).

| Variable | Required | What it is for |
|---|---|---|
| `NEXT_PUBLIC_FUJI_RPC_URL` | No (default public Fuji RPC) | Reads on C-Chain (receipts, USDC domain and balance) |
| `NEXT_PUBLIC_L1_RPC_URL` | Yes for L1 views | Ulak L1 RPC; its path holds only the public blockchain ID |
| `NEXT_PUBLIC_BRIDGE_MODE` | No (default `ictt`) | `oneway` shows refunds as queued instead of "on the way back" |
| `NEXT_PUBLIC_KYC_GATE` / `NEXT_PUBLIC_INVOICE_BOOK` / `NEXT_PUBLIC_PAY_ROUTER` / `NEXT_PUBLIC_TOKEN_HOME` / `NEXT_PUBLIC_NATIVE_TOKEN_REMOTE` | After deploy | Contract addresses; empty means the page shows "Not deployed yet" |
| `NEXT_PUBLIC_INVOICE_BOOK_DEPLOY_BLOCK` | After deploy | First L1 block scanned for invoice events |
| `NEXT_PUBLIC_L1_LOGS_CHUNK` | No (default 2,000) | Blocks per `eth_getLogs` request on the L1 |
| `PLATFORM_PRIVATE_KEY` | For `/api/pay` | Server-only, Fuji-only key that sends `PayRouter.pay`; mark it Sensitive on Vercel |
| `FUJI_RPC_URL` / `L1_RPC_URL` | No | Server-side RPC overrides for `/api/pay` |

**Vercel:** import the repo, set **Root Directory = `frontend`**, framework Next.js, and add the variables above. `/api/pay` returns the transaction hash as soon as it is broadcast (no receipt wait); the browser follows the receipt and the L1 delivery itself.

**Limits the frontend works around:**
- The public Fuji RPC answers `eth_getLogs` for at most 100 blocks, so the app never scans C-Chain history. A payment is tracked from its tx hash (kept in the URL as `?tx=` and in localStorage).
- L1 log scans go in chunks from the InvoiceBook deploy block and never ask past the head, which the node rejects.
- The USDC EIP-712 domain uses chainId 43113, so the wallet is switched to Fuji before signing. The L1 (362699, native USDC with 18 decimals) is added with `wallet_addEthereumChain` when the wallet does not know it.
- `/api/pay` checks the invoice on the L1 before it spends the buyer's authorization: Open or Partial, same seller, amount ≤ open balance, buyer and seller KYC-verified. Refunds cannot reach C-Chain yet, so a payment that would only be refunded is refused up front.
- The rate limit (10 requests per minute per IP) and the send lock for the platform key are in memory, per server instance.
- The L1 explorer links use `https://build.avax.network/explorer/fuji/362699/{tx,address}/…`. The routes exist, but the L1 is not in the Builder Hub chain registry, so a link only resolves for a visitor who added the L1 in Builder Console; others see "Chain Not Found" (`src/config/chains.ts`).

## 12. Project structure

```text
TODO: a short tree of the important folders and files, e.g.
.
├── contracts/      Solidity contracts, tests and deploy scripts
├── app/            frontend
├── hackathon.json  facts for the jury and the judge tool
└── docs/           diagrams and screenshots
```

## 13. What works, what does not

<!-- We want a real, live product. Mock data only for a feature that cannot run live yet, and always declared here and in hackathon.json → mocked. Claiming mocked parts as real costs more than declaring them. -->

| Feature | Status | Notes |
|---|---|---|
| TODO | ✅ Working / 🟡 Partial / 🧪 Mocked / ❌ Not started | TODO |
| L1 genesis supply vs. ICTT collateral | 🟡 Partial (collateral not added yet) | The Ulak L1 genesis gave the owner 1,000,000 native. 999,995 were sent to `0x000000000000000000000000000000000000dEaD` in L1 tx `0xc18685f45f06514245ddd8096d7a3102a63919dc7d361029eca222108ff02d18` (chain 362699), so they can never be spent. The remaining 5 native will be backed by 5 USDC of collateral on the ICTT home (`INITIAL_RESERVE_IMBALANCE = 5e18`). 0.000053 native of fees from the first L1 tx was burned before the treasury became the fee recipient. |

**Known limitations:** TODO

**Next steps:** TODO: what you would build in the next 3 months, and what you need for it.

## 14. Team

| Name | Role in this project | GitHub | Contact (X / LinkedIn) |
|---|---|---|---|
| Yakup Bozkurt | Full-stack (solo team) | [Nghtphl](https://github.com/Nghtphl) | TODO |

**After the hackathon:** TODO: will you keep building, and how much time can the team give it?

## 15. Anything else

<!--
Free space. Anything the jury should know that did not fit above: user
interviews, research, market size, extra demos, lessons learned, answers to
the questions judges usually ask (HACKATHON.md, Procedure step 6). Use
whatever format you like, or delete the section.
-->

TODO: or delete this section.

## 16. License

TODO: e.g. MIT, see [LICENSE](LICENSE). The template ships with MIT; change it if you need to.

---

<sub>Built at the DeFi Hackathon by 4Vision × Team1 Türkiye. Started from the DeFi Hackathon template, based on the <a href="https://github.com/Team1-Turkiye/hackathon-template">Team1 Türkiye hackathon template</a>.</sub>
