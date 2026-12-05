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
| **Challenge / track** | Payments & Stablecoins (also DeFi Infrastructure & Risk, as in `hackathon.json`) |
| **Short description** | USDC invoices for exporters: the buyer abroad pays with one signature and no AVAX. Ulak locks the USDC on Avalanche C-Chain and delivers the same amount, minted against it, to the seller on its own Avalanche L1 over ICM, where only approved businesses can transact. Every unit of the L1's gas token is backed by USDC locked on C-Chain, and the app shows that proof. |
| **Repository** | https://github.com/Nghtphl/ulak |
| **Live demo** | [ulak-rho.vercel.app](https://ulak-rho.vercel.app): the frontend on Vercel, reading and writing the live contracts on Fuji and the Ulak L1 |
| **Demo video** | TODO: 2.5 minutes at most (YouTube, Loom, Drive with public access) |
| **Pitch deck** | N/A |
| **Network** | Own Avalanche L1: Ulak (chain ID 362699); payments start on Avalanche Fuji (43113) |
| **L1 bonus claimed** | Yes, see section 3.3 |
| **Tech stack** | Solidity 0.8.25 + Foundry + OpenZeppelin; Avalanche ICM (Teleporter, icm-relayer); Next.js 16, React 19, wagmi 3, viem 2; Playwright |
| **Team** | Yakup Bozkurt (solo), see [Team](#14-team) |
| **Status** | Working end to end on Fuji and the Ulak L1 (payments in, payout on the L1). Mocked: KYC provider. Not available: refunds and cash-out back to C-Chain (§13) |

## 2. Event partner technologies

<!--
Avalanche is the partner of this event, and Avalanche Integration is 20% of
the score. Describe the feature that relies on it, not just "we deployed on
Avalanche". A project that would work the same on any EVM chain scores in the
middle; that is fine if it is true. DT Cloud and Boundless support the event;
list them if you used them.
-->

**Partner(s) of this event:** Avalanche (main). DT Cloud and Boundless (supporters).

**Did you use the partner's products?** Yes.

**What Avalanche does in this product:** Ulak runs on its own Avalanche L1 whose gas token is USDC. A buyer signs one USDC authorization on Fuji C-Chain; `UlakGateway` locks the USDC there and sends the payment over Avalanche ICM (TeleporterMessenger + Warp) to the L1, where `UlakMinter` mints the same amount of native USDC through the `nativeMinter` precompile and pays the invoice in the same call. The L1's `txAllowList` keeps it permissioned (KYC-approved sellers only) and `rewardManager` sends fees to the treasury.

**What you would lose on another EVM chain:** (1) USDC as the native gas token, minted only against USDC locked on C-Chain: on a generic EVM chain sellers would need a second token for gas. (2) Chain-level permissioning (`txAllowList`) and a fee recipient we control. (3) Native cross-chain messaging between C-Chain and our chain, signed by the Primary Network validators, with no third-party bridge.

| Partner | Product | What it does in your project | How central is it? |
|---|---|---|---|
| Avalanche | Own L1 (Builder Console, managed node, Fuji) with precompiles `nativeMinter`, `txAllowList`, `rewardManager`, `warp` | USDC is the gas token; only `UlakMinter` mints it, against USDC locked on C-Chain; only allowlisted addresses transact; fees go to the treasury | Core |
| Avalanche | ICM: TeleporterMessenger v1 + Warp, our own `icm-relayer` v1.8.4 | `UlakGateway.pay` → `sendCrossChainMessage` → relayer → `UlakMinter.receiveTeleporterMessage` (checks messenger, source chain and sender). Live: invoice 1 paid in two messages (§3.2) | Core |
| Avalanche | C-Chain + Circle USDC (EIP-3009) | The buyer signs one `ReceiveWithAuthorization` and pays no gas; the platform submits it | Core |
| Avalanche | ICTT (`ERC20TokenHome` → `NativeTokenRemote`, `sendAndCall`) | `PayRouter` and `InvoiceBook`'s native rail are built and tested against the real icm-contracts, but not live: ICTT needs L1 → C-Chain messages, which cannot be relayed from this L1 today (§15). It is the next step once that works | Planned (built, not deployed) |
| Avalanche | Avalanche MCP server, avalanchego / icm-services source | Addresses, chain IDs, Warp gas and relayer behaviour were read from these, not guessed | Supporting |

**Bonus tasks attempted:** L1 bonus (details in section 3.3).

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

¹ Chain 362699 is not in Builder Hub's chain catalog, so its explorer pages open only for visitors who added the L1 in Builder Console. Anyone can read the same data with `cast receipt <tx> --rpc-url {L1 RPC from §3.3}`. The frontend's `/l1/tx/<hash>` page does the same for every visitor (§3.3).
² The Builder Hub verifier only accepts catalogued chains. Instead, `contracts/script/deploy/deploy.sh ow-l1-bytecode` deploys the same sources with the same constructor arguments on a local anvil and compares the runtime code: all three match.

### 3.2 Transactions the demo shows

One real payment, end to end, on 2026-12-04 (UTC). Invoice 1 for 1.00 USDC, paid in two parts. Then two recovery tests with the relayer stopped on purpose (invoices 2 and 3, 0.01 USDC each): a missed delivery recovered by hand, then by the watchdog.

| What happens | Network | Explorer link |
|---|---|---|
| Seller creates a 1.00 USDC invoice | Ulak L1 | [`0xabd57492…`](https://ulak-rho.vercel.app/l1/tx/0xabd57492a1cd9dca734f3821ec16e4274a5867b951bfaf4e12b73780d74e0433) |
| Buyer signs 0.60 USDC once; the platform submits it, UlakGateway locks it and sends Teleporter message `0x5e2905e0…` | Fuji | [`0xc942b9ec…`](https://testnet.snowtrace.io/tx/0xc942b9ecb32e9c47ff89c7ba858199bc386ac371499a4e06fe29116f94985911) |
| Our relayer delivers it ~4 s later: UlakMinter mints 0.60, InvoiceBook marks the invoice **Partial** | Ulak L1 | [`0xb2cb07cd…`](https://ulak-rho.vercel.app/l1/tx/0xb2cb07cd29e012902dfb655a6eb1e5ff24a262e9113c6138f9b1de6950839b66) |
| Buyer signs the remaining 0.40 USDC; UlakGateway locks it and sends message `0x5179def9…` | Fuji | [`0x5066af0f…`](https://testnet.snowtrace.io/tx/0x5066af0fffcd94a3f6324f3739d55e1a6a970d53e470213a0a1a60ca2008b052) |
| Relayer delivers it: invoice **Paid**, seller credited 1.00 USDC on the L1 | Ulak L1 | [`0x84ed5f1e…`](https://ulak-rho.vercel.app/l1/tx/0x84ed5f1e5e7b8641a90777f97613db3e24e5089bae9933ca3f8a90928e2b2524) |
| Setup: operator locks 4.999947 USDC on C-Chain to back the L1 supply that existed before the bridge | Fuji | [`0x24bf9cae…`](https://testnet.snowtrace.io/tx/0x24bf9cae6b2999b2f21b5ee09b2b59b23f25ff534539e55a24ac9e51647a0f98) |
| Setup: UlakMinter allowed to mint (nativeMinter `setEnabled`) | Ulak L1 | [`0x95811eea…`](https://ulak-rho.vercel.app/l1/tx/0x95811eea53ec82da51bb7402a69d8f9ec0f3b7629a2cea0e47f04550a24d7797) |
| Recovery test A, relayer stopped on purpose: seller creates invoice 2 for 0.01 USDC | Ulak L1 | [`0x1d2a2cda…`](https://ulak-rho.vercel.app/l1/tx/0x1d2a2cda4398c88dca85153d274a47054312ad5d13228b148bc278c6d16e6791) |
| Recovery test A: buyer pays 0.01 USDC while the relayer is stopped; UlakGateway locks it and sends the message | Fuji | [`0x86c00940…`](https://testnet.snowtrace.io/tx/0x86c0094079e1e6f97113f2fc223f982cfa9f263579cdf8e592c1ccf491212ed4) |
| Recovery test A: the restarted relayer starts from the chain head and skips it, so it is delivered by hand with `relayer/deliver.sh`; invoice 2 **Paid** | Ulak L1 | [`0xb45f7e0d…`](https://ulak-rho.vercel.app/l1/tx/0xb45f7e0d8699573eb4b6aa925e52e7fb1325c586986979862b98e5f7c2cab7e5) |
| Recovery test B, relayer stopped on purpose: seller creates invoice 3 for 0.01 USDC | Ulak L1 | [`0x856c2b56…`](https://ulak-rho.vercel.app/l1/tx/0x856c2b56b66a04f12662ae555441fb21564ef55dcc5a8cca47b803f57d560a7f) |
| Recovery test B: buyer pays 0.01 USDC while the relayer is stopped | Fuji | [`0xbcee93a1…`](https://testnet.snowtrace.io/tx/0xbcee93a18fd4b9d9d965c0c6f217cd46ea539c313a01fa8039885770083fc35b) |
| Recovery test B: `relayer/watchdog.sh` restarts the relayer, sees the payment undelivered after 846 s and delivers it (via `deliver.sh`); invoice 3 **Paid**. Its first runs found two watchdog bugs, fixed before this delivery (relayer/README.md) | Ulak L1 | [`0x72e4911b…`](https://ulak-rho.vercel.app/l1/tx/0x72e4911b62df658394cb8713050df8f902004bf5a40a4eec74261f6cbded90e2) |
| QA run: a test seller creates invoice 4 for 0.10 USDC through `/seller` | Ulak L1 | [`0x168e80c2…`](https://ulak-rho.vercel.app/l1/tx/0x168e80c2a62e752522ab20d398d7e932871e4a636ad3b2cd79797533d4f00010) |
| QA run: test buyer signs 0.04 USDC once in `/pay/4`; the platform submits it | Fuji | [`0x56912752…`](https://testnet.snowtrace.io/tx/0x56912752a972fd9ae84b18563716d318ece64e88c3305eb0ee105dc3f3b64832) |
| QA run: relayer delivers it: invoice 4 **Partial** | Ulak L1 | [`0xd0e222d5…`](https://ulak-rho.vercel.app/l1/tx/0xd0e222d583dc77d085b169b6dacd072dd4d45daae8c7d00009abe34060311d0f) |
| QA run: buyer pays the remaining 0.06 USDC ("Pay the remaining 0.06 USDC") | Fuji | [`0x01d58ca3…`](https://testnet.snowtrace.io/tx/0x01d58ca3b007b9d20aba5ba751c0596b8cb27e549ba91eec69e14b23b0ca71ad) |
| QA run: relayer delivers it: invoice 4 **Paid** | Ulak L1 | [`0xaefec240…`](https://ulak-rho.vercel.app/l1/tx/0xaefec240a73ac8446b6dc879426d0299a470d06927eba9d95e5115d30de74a52) |
| QA run: the test seller withdraws 0.10 on the L1 | Ulak L1 | [`0x146affe7…`](https://ulak-rho.vercel.app/l1/tx/0x146affe7685b97c2099bb0686237118957ad7c5706b6a9cef8a03c4c3354f517) |

After the demo (invoice 1): `UlakGateway.totalPaidUsdc6` = `UlakMinter.totalMintedUsdc6` = 1,000,000. After the two recovery tests (invoices 2 and 3, 0.01 USDC each) both were 1,020,000. On 2026-12-05 the final QA pass (docs/audit/) ran one more real payment through the product (invoice 4, 0.10 USDC, paid 0.04 + 0.06 and withdrawn by its test seller; the rows below). Read from the chains on 2026-12-05 00:38 UTC with `e2e/scripts/invariants.mjs` (read-only; same formulas as `deploy.sh ow-status` and `ow-collateral`): paid = minted = **1,120,000 usdc6**; UlakGateway holds **6,119,947 usdc6** (`totalLockedUsdc6` = collateral 4,999,947 + paid 1,120,000, equal to its USDC balance); the spendable L1 supply is 6,119,946,704,999,946,705 wei (genesis alloc + 1.12 native minted − `0x…dEaD` − 53,295,000,053,295 wei of fees burnt to `0x0100…0000` before the `rewardManager` reward address was set; fees since then go to the treasury, which held 6,456,921,006,456,921 wei on 2026-12-05), so locked × 1e12 ≥ supply. The L1 transaction links above open the app's own `/l1/tx` page (§3.3).

### 3.3 Own Avalanche L1

| | |
|---|---|
| **Name / chain ID** | Ulak, EVM chain ID 362699, blockchain ID `Aa4ibAsZfzrEXtDa13xEYiF7PA4iAZd5ARb16jrjixTxGvjBk`, subnet `2trTwiC4SQFZd9mNEr3juqUSzkC1y73qEWqSPMQjHnFejoQ6CP` (Fuji) |
| **RPC URL** | `https://managed-nodes.avax.network/ext/bc/Aa4ibAsZfzrEXtDa13xEYiF7PA4iAZd5ARb16jrjixTxGvjBk/rpc` |
| **Explorer** | [ulak-rho.vercel.app/l1/tx/](https://ulak-rho.vercel.app/l1/tx/): our own L1 transaction page. Paste a hash, or open `/l1/tx/<hash>`; it reads the receipt from the L1 RPC above, decodes Ulak's events and gives the `curl` command to check it yourself. Secondary: [Builder Hub](https://build.avax.network/explorer/fuji/362699), which opens only for visitors who added the L1 in Builder Console (note ¹ above) |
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
- **How you used AI:** Claude Code (Opus and Sonnet) with the Avalanche MCP server: smart contracts, Foundry tests, deploy and ICTT scripts, relayer setup, frontend, documentation. A second Claude Code session in read-only mode did independent security reviews of the contracts. A final QA and development pass ("son_rotus", 2026-12-05, `docs/audit/`) was run by Claude Code (Opus 5.5 and Sonnet 5.5) with independent review sub-agents: tests of the contracts (mutation testing, Halmos, deep fuzz), of the API, of the relayer scripts and of every page in Chromium and WebKit (Firefox could not be launched on the test machine); every defect was fixed from its root cause with a failing test first and a review (`docs/audit/FINDINGS.md`). Claude (chat) helped with research (Avalanche docs, Builder Console and avalanchego source), architecture decisions, review and the demo script.

---

## 5. Problem

A small manufacturer in Türkiye sells goods to a buyer in Germany and sends an invoice. Today the money travels by international bank transfer: it takes days, both banks and intermediaries take fees, and until it lands nobody can say where it is. Some exporters already accept stablecoins to avoid this, but then a new set of problems starts. Incoming transfers do not carry the invoice number, so someone matches them to invoices by hand. The seller does not know who is behind the sending address. The buyer has to buy AVAX or ETH first just to pay the network fee. And the accountant gets a wallet history instead of receipts. The payment is fast, but collecting an invoice is still slow, manual and hard to audit.

## 6. Solution

Ulak is an invoice and payment app on its own Avalanche L1. The seller issues an invoice on the L1; the buyer pays it from Avalanche C-Chain with one USDC signature and no AVAX; the payment arrives on the L1 as native USDC, backed 1:1 by the USDC locked on C-Chain. The user's path:

1. The seller (approved by the operator) creates an invoice on `/seller` and sends the pay link `/pay/<id>`. The buyer opens it, connects a wallet and signs one USDC authorization (EIP-3009) on Fuji. The platform submits it and pays the gas.
2. `UlakGateway` locks the USDC on C-Chain and sends a Teleporter message; our relayer delivers it to the L1 in a few seconds, where `UlakMinter` mints the same amount of native USDC and `InvoiceBook` applies it (partial payments are supported).
3. The invoice shows Partial or Paid with a receipt that links every stop (Fuji tx, L1 tx). The seller withdraws the native USDC on the L1; the accountant can export a CSV.

**What makes it different:** (1) USDC is the L1's gas token and every unit is backed by USDC locked on C-Chain, with the proof on the landing page and `/ops`. (2) The buyer needs one signature and no AVAX; the receipt shows each stop and its real delivery time.

**Business model:** The seller pays, the buyer never does. Today the only revenue is the L1's transaction fees, which `rewardManager` sends to the Ulak treasury instead of burning them. Planned: a small percentage fee per paid invoice (the rate is not set yet), taken in USDC on the L1 when the payment is applied, plus a monthly plan for sellers with high invoice volume. The platform's cost per payment is the C-Chain gas it pays for the buyer and the relayer's L1 gas (gas figures in §8.1).

## 7. Demo

<!-- Screenshots or GIFs of the real product. Put the files in docs/assets/. -->

![Landing page](docs/assets/screenshot-1-home.png)

*Landing (the receipt on the right is labelled "Example receipt").*

![Payment receipt of invoice 1](docs/assets/screenshot-2-receipt.png)

*`/pay/1?tx=0x5066af0f…`: the real payment of §3.2 with its Fuji and L1 transactions and the delivery time read from block timestamps.*

![Ulak L1 transaction page](docs/assets/screenshot-3-l1-tx.png)

*`/l1/tx/<hash>`: the receipt read from the L1 RPC, with Ulak's events decoded.*

**How to try it:** (1) Open [ulak-rho.vercel.app/pay/1](https://ulak-rho.vercel.app/pay/1): invoice 1, paid 1.00 USDC. Add `?tx=0x5066af0fffcd94a3f6324f3739d55e1a6a970d53e470213a0a1a60ca2008b052` to see the receipt of its second payment and the delivery time. (2) Open any L1 link of §3.2, for example [`/l1/tx/0x84ed5f1e…`](https://ulak-rho.vercel.app/l1/tx/0x84ed5f1e5e7b8641a90777f97613db3e24e5089bae9933ca3f8a90928e2b2524), and compare it with `cast receipt` (the page prints the command). (3) On the landing page, "How this is checked" explains the locked-versus-supply figures. (4) Paying or creating an invoice needs a wallet the operator has approved (KYC is manual on testnet): ask the team, there is no public faucet or test wallet for it. No secret or private key is needed to read anything above.

## 8. Architecture

<!--
Edit the diagram below (GitHub renders Mermaid). Show the real components
and the real data flow: frontend, wallet, contracts, oracles, backend or
indexer, AI model calls, other protocols.
-->

```mermaid
flowchart LR
    Buyer([Buyer wallet]) -- "1 sign EIP-3009 (no gas)" --> FE[Next.js frontend]
    FE -- "2 POST /api/pay" --> API["/api/pay (platform key)"]
    subgraph Fuji["Fuji C-Chain"]
      GW["UlakGateway<br/>locks USDC"]
      USDC[(Circle USDC)]
      TMF[TeleporterMessenger]
    end
    API -- "3 pay(...)" --> GW
    GW -- receiveWithAuthorization --> USDC
    GW -- sendCrossChainMessage --> TMF
    TMF -. "4 Warp message, signed by Primary Network validators" .-> R[icm-relayer]
    subgraph L1["Ulak L1 (362699, gas = USDC)"]
      TML[TeleporterMessenger]
      M["UlakMinter"]
      NM{{nativeMinter precompile}}
      IB[InvoiceBook]
      K[KycGate]
    end
    R -- "5 receiveCrossChainMessage" --> TML
    TML --> M
    M -- mintNativeCoin --> NM
    M -- "receiveFromMinter{value}" --> IB
    IB --> K
    Seller([Seller]) -- "createInvoice / withdraw (txAllowList)" --> IB
```

**Components**

| Component | Responsibility | Tech |
|---|---|---|
| `UlakGateway` (Fuji) | Redeems the buyer's EIP-3009 signature (nonce bound to invoice, seller, amount, salt, L1, minter, book, gateway), locks the USDC, sends one Teleporter message per payment; holds the collateral for the pre-bridge L1 supply. No owner withdraw: USDC leaves only on a message from an L1 releaser that is not set yet | Solidity, Ownable2Step, ReentrancyGuard |
| `UlakMinter` (L1) | Accepts a message only from the L1 TeleporterMessenger, from Fuji C-Chain, sent by `UlakGateway`; mints `amount × 1e12` native and passes it to `InvoiceBook` in the same call, so a failed payment mints nothing | Solidity, `nativeMinter` precompile |
| `InvoiceBook` (L1, `Rail.Minter`) | Invoices, partial payments, seller balances (pull `withdraw` in native USDC), refund queue for overpayments and unverified buyers | Solidity |
| `KycGate` (L1) | Operator-approved KYC list | Solidity |
| `icm-relayer` | Relays Fuji → L1 only, and only messages whose origin is `UlakGateway` | Docker, v1.8.4 |
| Frontend + `/api/pay` | Signing, submission with the platform key, live journey (signed → submitted → relayed → recorded), seller dashboard, ops page with refund queue and proof of backing | Next.js 16, wagmi, viem |

**Key flows:** The seller creates an invoice on the L1. The buyer opens `/pay/<id>`, enters an amount and signs a USDC `ReceiveWithAuthorization` to `UlakGateway` on Fuji. `/api/pay` recomputes the nonce, checks the invoice and both KYC flags on the L1, simulates and sends `UlakGateway.pay`. The gateway pulls the USDC and sends a Teleporter message `(invoiceId, seller, buyer, amount)` to `UlakMinter`. Our relayer has the Primary Network validators sign it and delivers it to the L1 TeleporterMessenger, which calls `UlakMinter` with `requiredGasLimit = 260,000`. The minter mints the amount and `InvoiceBook` applies it (Partial or Paid); excess or an unverified buyer goes to the refund queue. In the live demo each delivery took 2 to 4 seconds.

**Design decisions:**
- **One way, mint against lock.** L1 → C-Chain messages cannot be relayed from this L1 today (§15), so nothing in the live path needs one: USDC is locked on C-Chain and minted on the L1. The same amount is checked by an invariant test (paid on C-Chain = minted on the L1 + in flight) and on chain (`deploy.sh ow-status`).
- **No exit and no owner withdraw on the gateway.** The locked USDC can only be released by a message from an L1 contract set once later (`setL1Releaser`); until then `receiveTeleporterMessage` reverts. Refunds and seller payouts stay on the L1 for now (§13).
- **Business errors never revert the delivery.** Unknown, paid or cancelled invoice, wrong seller, overpayment or an unverified buyer: the minted amount is credited or queued for refund, so every delivered payment is accounted for on the L1. Only source checks (messenger, chain, sender) revert.

### 8.1 Security and risks

<!--
Technical Execution & Security is 25% of the score. For each risk: does it
apply, how is it handled, which test covers it. "N/A" plus a reason is a
valid answer; an empty row is not.
-->

| Risk | Applies? | How it is handled | Test |
|---|---|---|---|
| Reentrancy | Yes: `withdraw` and `refund` send value; `receiveTokens`, `receiveFromMinter` and `payErc20` take it; `UlakGateway` moves USDC | `nonReentrant` on every function that moves funds (`InvoiceBook`, `UlakGateway.pay`, `lockCollateral`, `receiveTeleporterMessage`); state and events before external calls (checks-effects-interactions; Slither's reentrancy detectors are clean); sellers are paid by pull (`withdraw`), never inside a delivery. `UlakMinter` has no `receive()`, so it cannot be sent native coin outside a mint | `test_Reentrancy_WithdrawCannotBeReentered`, `test_Reentrancy_ReceiveTokensCannotBeReenteredFromWithdraw`, `test_Minter_RejectsNativeTransfers` |
| Oracle manipulation / stale prices | No | No prices are used: USDC is paid and settled as USDC (6 decimals on C-Chain, native 18 decimals on the L1, fixed 1e12 scale) | N/A |
| Liquidation / insolvency / bad debt | Partly: `InvoiceBook` holds buyers' and sellers' money | No lending. Every unit received is either credited to the invoice's seller or queued for refund; `InvoiceBook` balance is always at least seller credit + pending refunds (exactly equal unless someone force-sends native coin) | `testFuzz_PaymentsConserveFunds`, `_assertSolvent` in `InvoiceBook.t.sol` |
| Access control (admin, upgrade, pause) | Yes | **One-way (live):** `UlakGateway` owner can only add collateral, set `requiredGasLimit` (never below `MIN_REQUIRED_GAS`) and set the L1 releaser once; there is no withdraw, rescue or sweep. `UlakMinter.setGateway` and `InvoiceBook.setMinter` can be called once, non-zero. `receiveFromMinter` only from the minter, only on `Rail.Minter`. **ICTT:** No upgradeability. `Ownable2Step` owner on `KycGate` (approve accounts), `InvoiceBook` (set router once, operators, refund gas) and `PayRouter` (gas limits). Refunds only by operators. `receiveTokens` only from the configured NativeTokenRemote, source blockchain ID, TokenHome and PayRouter | `test_RevertWhen_CallerIsNotRemote`, `test_RevertWhen_WrongSourceChain`, `test_RevertWhen_WrongTokenHome`, `test_RevertWhen_WrongRouter`, `test_RevertWhen_RefundByNonOperator`, `test_RevertWhen_SetPayRouterTwice`, `test_RevertWhen_AdminByNonOwner`; one-way: `test_NoOwnerExitFunctions`, `test_SetRequiredGasLimit_OwnerAndFloor`, `test_SetL1Releaser_OnceOnlyOwnerNonZero`, `test_LockCollateral_OnlyOwnerNonZero`, `UlakMinter.t.sol` (setGateway / setMinter once, only the minter) |
| Decimals and rounding | Yes: 6-decimal USDC ↔ 18-decimal native | Accounting in 6 decimals (`amountUsdc6`). In: `msg.value / 1e12`, rejecting non-multiples. Out: always `amountUsdc6 * 1e12`, so bridging back leaves no remainder | `test_Decimals_NativeInIsScaledDownTo6`, `test_Decimals_WithdrawPaysExactly1e12PerUnit`, `test_RevertWhen_ValueNotWholeUsdcUnit`, `test_Refund_BridgesBackToBuyerOnCChain` |
| Front-running / MEV | Yes: the buyer's signature is visible in the mempool | One-way: the nonce is `UlakGateway.payNonce = keccak256(abi.encode(keccak256("Ulak.Pay.oneway.v1"), invoice, seller, amount, salt, L1, UlakMinter, InvoiceBook, gateway))`, redeemable only by the gateway (`receiveWithAuthorization` requires payee = caller); same properties as below. ICTT: the EIP-3009 nonce is `payNonce(invoice, seller, amount, salt, L1, remote, book, router)` (the salt lets a buyer pay the same amount twice); a copied signature cannot be pointed at another invoice, seller, amount or destination, only the payee (router) can redeem it, and it works once. Front-running `pay` with the same arguments makes the payment the buyer asked for | `PayRouter.fork.t.sol` (real Fuji USDC): `test_Fork_RevertWhen_SomeoneElseRedeemsSignature`, `test_Fork_RevertWhen_InvoiceOrSellerSwapped`, `test_Fork_RevertWhen_SignatureReplayed`, `test_Fork_RevertWhen_AmountChanged`; one-way (real Fuji USDC): `test_Pay_NonceBindsEveryField`, `test_PayNonce_BindsDestinations`, `test_Pay_RejectsReuse`, `test_Pay_RejectsWrongSigner`, `test_Pay_RejectsExpired` |
| First-depositor / share inflation (vaults) | No | No vault or shares | N/A |
| Trust assumption: `TREASURY_L1` | ICTT only (not live) | `TREASURY_L1` is the ICTT `fallbackRecipient`: if `receiveTokens` reverts (e.g. out of gas), the remote sends the payment there with `sendValue`. It must be an EOA (or a contract that accepts native coin), otherwise the delivery reverts and the message has to be retried. It is a platform EOA on the txAllowList; such payments are matched by hand from `CallFailed` and the source tx and refunded | Deployment check: no code at `TREASURY_ADDRESS` |
| Unbacked minting on the L1 (nativeMinter admin) | Yes | Only `UlakMinter` is Enabled on `0x0200…0001` (L1 tx `0x95811eea…`), and it mints only what a verified message from `UlakGateway` carries. The L1 owner (deployer) **keeps the Admin role on purpose**: it is the emergency stop. If a bug shows up in `UlakMinter`, the owner calls `setNone(UlakMinter)` and no more native USDC can be minted; payments already locked on C-Chain stay in `UlakGateway`. The cost: the same key could enable another minter or mint with no USDC locked, so the backing check (locked ≥ supply) is public and live. On mainnet this role moves to a multisig. `deploy.sh ow-demote-cmd` prints the command that would remove the role for good; it was not run | On chain: `deploy.sh ow-status` prints both roles; `ow-collateral` / the ops page show locked ≥ supply |
| Cross-chain message spoofing | Yes: anyone can send a Teleporter message to `UlakMinter` | `UlakMinter.receiveTeleporterMessage` requires `msg.sender` = the L1 TeleporterMessenger, source = Fuji C-Chain, origin = `UlakGateway` (set once). The relayer config also relays only messages whose origin is the gateway. `UlakGateway.receiveTeleporterMessage` reverts until an L1 releaser is set, then checks messenger, source = the L1 and origin = releaser | `test_Receive_RejectsWrongMessenger`, `test_Receive_RejectsWrongChain`, `test_Receive_RejectsWrongOriginSender`, `test_Receive_RejectsWhileGatewayUnset`, `test_E2E_ForeignSenderCannotMint`, `test_Release_SourceChecks`, `test_Release_ClosedWhileReleaserUnset` |
| Bridge solvency (L1 supply vs. USDC locked) | Yes | Every native unit on the L1 is backed by USDC in `UlakGateway`: payments are minted 1:1 (6 → 18 decimals) only after the USDC is locked; the supply that existed before the bridge (genesis 1,000,000 − 999,995 sent to `0x…dEaD` − fees burnt at `0x0100…0`) is covered by 4.999947 USDC of collateral, rounded up. Live after the demo: 5,999,947 usdc6 locked ≥ 5,999,946,704,999,946,705 wei supply | Invariants (`OneWay.invariant.t.sol`, 128,000 calls each): paid = minted + in flight, gateway USDC = accounted locked ≥ minted, book balance = seller credit + pending refunds, refund never sent. On chain: `deploy.sh ow-collateral` |
| Delivery out of gas | Yes | `requiredGasLimit` ≥ `MIN_REQUIRED_GAS` = 260,000: the worst `UlakMinter` path measured with `--isolate` (first delivery with an overpayment: 167,611 + 31,756 for the mint precompile = 199,367) + 30%; 63/64 of 260,000 = 255,937 still covers it. If a delivery still fails, Teleporter stores the message as failed (nothing minted, the mint is undone with the call) and **anyone** can run `retryMessageExecution` on the L1 with more gas | `OneWayGas.t.sol` (`test_Gas_MinRequiredGas`, `test_MinRequiredGasDeliversWorstCase`), `test_E2E_OutOfGasDeliveryIsRetried`, `test_E2E_FailedBeforeMintPermissionIsRetried` |
| Refunds on the one-way bridge | Yes | Nothing travels back to C-Chain, so `InvoiceBook.refund` reverts with `RefundBridgeUnavailable` on `Rail.Minter` and the refund stays queued with its native backing on the L1 (nothing is burnt). A refund has to go back to the buyer's C-Chain address, which needs an L1 → C-Chain message; the L1's managed validator cannot sign that direction yet (§15). So in this version refunds wait in the `InvoiceBook` queue, safely and fully backed, and there is no refund to C-Chain. The exit is planned for the next `InvoiceBook` version, once L1 → C-Chain relaying works: that version will add the refund path out of the queue, and `UlakGateway` already has its side ready (`setL1Releaser`, `receiveTeleporterMessage`). The deployed book does not refund by itself when the exit opens. The API refuses the common causes up front (overpayment, unverified buyer or seller, closed invoice), and since the QA pass it also counts payments still on their way, so two concurrent payments cannot overpay one invoice. The UI says "Queued: returns when the C-Chain exit opens." | `test_Book_RefundRevertsOnMinterRailAndQueueStays`, `invariant_RefundAlwaysReverts` |
| Relayer liveness | Yes | One relayer (ours). It starts from the chain head (`process-missed-blocks: false`, see relayer/README.md), so a message sent while it is down is not picked up on restart. **Measured on 2026-12-05 (QA finding SF-1):** icm-relayer v1.8.4 still asks the public Fuji RPC for 200-block log ranges after a WebSocket drop and on an hourly catch-up, the RPC allows 100, and the relayer exits and is restarted by Docker from the chain head: 11 restarts by 2026-12-05 04:45 UTC, since 22:26 UTC almost exactly once an hour (01:44, 02:44, 03:45, 04:45). **Fixed on 2026-12-05 08:44 UTC:** the relayer's Fuji source now uses `avalanche-fuji-c-chain-rpc.publicnode.com` (HTTP and WebSocket), which accepts 200-block ranges; `watchdog.sh` and `deliver.sh` still read Fuji from `api.avax-test.network`, so the backup path does not depend on it. Verified with a live 0.01 USDC payment (invoice 5: Fuji `0x50cf0699…` → L1 `0xa1c4c7ea…`, 3 s by block times, delivered by the relayer itself), then no restart and no listener error through the next hourly catch-up (watched until 09:52 UTC; before the switch every hourly catch-up ended in a restart). Rollback: relayer/README.md. Before the switch, a payment sent inside a restart window was skipped and recovered by the watchdog (below); the payment is safe meanwhile (USDC locked, message stored on Fuji). `scripts/preflight.sh` lists such payments and `relayer/deliver.sh <fuji tx>` delivers one through the relayer's `/relay` API, tested live (invoice 2). One delivery costs at most 803,092 gas on the L1 (upper bound, measured against the real L1 Teleporter predeploy); the two live deliveries used 456,690 (first ever, cold storage) and 383,693 gas at 1 gwei, 0.00084 native together, so its 0.5 native covers several hundred deliveries | `OneWayDeliveryBudget.fork.t.sol`; live recovery test in relayer/README.md |
| Business errors inside the bridge call | Yes | `receiveTokens` reverts only on source checks. Unverified buyer, unknown/paid/cancelled invoice, wrong seller and overpayment go to a refund queue, because a revert would send the money to the fallback address without saying whose it is | `test_UnverifiedBuyer_QueuesFullAmount`, `test_PaidInvoice_QueuesRefund`, `test_CancelledInvoice_QueuesRefund`, `test_WrongSeller_QueuesRefund`, `test_UnissuedInvoiceWithZeroSeller_QueuesRefund`, `test_Overpayment_QueuesExcess`, `test_ViaRemote_RevertGoesToFallbackRecipient` |
| Two payments overpaying one invoice (API race) | Yes: the open balance is read from the L1, which lags the Fuji tx by seconds | `/api/pay` keeps a per-invoice reservation of payments it has sent (`frontend/src/server/inflight.ts`), refuses a second payment that no longer fits, refuses a signature already being sent, and refuses a partial that would leave less than the 0.01 USDC minimum due. The registry is per server instance, like the rate limit: on several instances the race is narrowed, not closed. The contract still queues any excess as a refund (see the refunds row) | `pay.test.ts` ("in-flight payments") |
| A foreign transaction shown as this invoice's receipt | Yes: `?tx=` is read from the URL | The pay page decodes the Fuji receipt's `PaymentSent` and drops a hash that pays another invoice (or no invoice) before reading any outcome | `paid-invoice.test.ts`, e2e `regressions.spec.ts` (F-001) |
| Clickjacking, content sniffing, API abuse | Yes: the pay page sits around a wallet's "sign" step | `frame-ancestors 'none'` + `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` on every route (no script CSP yet: it needs nonces); `/api/pay` refuses bodies over 16 KiB, `/api/l1` counts bytes, charges a batch per item, needs an address for `eth_getLogs` (≤ 10,000 blocks) and caps answers at 3 MB; error replies never echo node messages | `headers.test.ts`, `l1-read.hardening.test.ts`, `pay.hardening.test.ts` |
| Anyone can call `UlakGateway.pay` with a signature they hold | Yes (QA finding F-022) | `pay` is permissionless by design on the one-way bridge, so the API's KYC and open-balance checks protect the normal path only; a buyer who self-submits a signature for a closed invoice gets a queued refund (self-harm). The contract is frozen | `UlakGateway.fork.t.sol` |
| `setRequiredGasLimit` has no upper bound | Yes (QA finding F-023) | Owner-only; a too-low value is refused (`MIN_REQUIRED_GAS`), an excessive one would ask relayers for more gas than a delivery needs; the owner can lower it. The contract is frozen | `ContractsDeep.t.sol` |

**Static analysis:** Slither 0.11.4 (`slither . --filter-paths 'lib/|test/'` from `contracts/`, 100 detectors, 29 contracts): 21 results, all `naming-convention` and kept on purpose: immutables written in UPPER_CASE (`USDC`, `TELEPORTER`, `ULAK_MINTER`, ...) and `IFiatTokenV2.DOMAIN_SEPARATOR()`, whose name is fixed by EIP-2612/EIP-3009. Fixed along the way: `PayRouterSet` now indexes its address (`unindexed-event-address`); `reentrancy-benign` in `UlakGateway.pay` and `reentrancy-events` in `UlakMinter` (state and event moved before the external calls). No medium or high results.

## 9. Tech stack

| Layer | Technology | Why this choice |
|---|---|---|
| Contracts | Solidity 0.8.25 (EVM shanghai), Foundry, OpenZeppelin 5.7.0 | Same compiler and EVM target as icm-contracts v1.0.9, whose ICTT interfaces we implement; shanghai runs on both C-Chain and the L1 |
| Frontend | Next.js 16 (App Router), React 19, wagmi 3 + viem 2, TanStack Query, Tailwind CSS 4 (theme and utilities, no preflight) with plain CSS for the receipt design, fonts via `next/font` (Fraunces, Source Sans 3, JetBrains Mono) | Injected wallets only, typed EIP-712 signing and L1 reads with viem; no UI or animation library: the receipt edges, stamp and printing effects are CSS, and every motion is off under reduced motion |
| Backend / indexing | Next.js route handlers (`/api/pay` relays the buyer's signed authorization with the platform key; `/api/l1` is a cached, read-only proxy to the L1 RPC); icm-relayer v1.8.4 in Docker plus a Bash watchdog (`relayer/`) | The platform key pays the buyer's gas; the proxy keeps the managed L1 node under its rate limit. No indexer: the app reads events straight from the RPCs |
| Oracles / data | N/A | No prices: USDC is paid and settled as USDC (§8.1) |
| AI / ML | N/A | The product has no AI component; AI was used to build it (§4) |
| Blockchain | Avalanche Fuji C-Chain and the Ulak L1 (Solidity, Foundry, viem, wagmi); Teleporter and Warp for ICM; nativeMinter, txAllowList and rewardManager precompiles | See §2 |

## 10. AI and agents

<!-- If your project has no AI component, write "N/A". -->

N/A. Ulak has no AI component at runtime: no model decides, signs or sends anything. AI was used only to build and test it (§4).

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
| `PLATFORM_ADDRESS` / `PLATFORM_PRIVATE_KEY` | For gasless payments | Fuji-only key that submits `pay` for buyers (`UlakGateway` in oneway, `PayRouter` in ictt); holds a small AVAX balance; lives in Vercel as a secret env var. One `PayRouter.pay` is about 351,000 gas (`PayRouterGasForkTest`) |
| `INITIAL_RESERVE_IMBALANCE` | For ICTT setup | Unbacked native supply the remote declares (18 decimals); the home asks for the same amount of USDC as collateral |
| `TOKEN_HOME` / `L1_TELEPORTER_REGISTRY` / `NATIVE_TOKEN_REMOTE` | Filled in during ICTT setup | Addresses created by `contracts/script/ictt/ictt.sh` |
| `KYC_GATE` / `INVOICE_BOOK` / `ULAK_MINTER` / `ULAK_GATEWAY` / `PAY_ROUTER` | Filled in during deploy | Addresses created by `contracts/script/deploy/deploy.sh` (`PAY_ROUTER` only for ictt) |
| `BRIDGE_MODE` | Yes for one-way steps (`oneway` is live) | `oneway`: `UlakGateway` → `UlakMinter`, only Fuji → L1 is relayed, refunds stay queued. `ictt`: PayRouter + ICTT, two-way relaying, refund operator set |
| `ONEWAY_REQUIRED_GAS` | No (default 260,000) | Teleporter gas for a `UlakMinter` delivery; the gateway refuses less than `MIN_REQUIRED_GAS` |
| `TEST_SELLER_*` / `TEST_BUYER_*` | Only for the live demo | Testnet-only accounts used for the demo payment in §3.2 |
| `OPERATOR_ADDRESS` | No (default the L1 owner) | Address allowed to send queued refunds; must be on the L1 txAllowList |
| `KYC_VERIFIED` | For `deploy.sh kyc-batch` | Comma-separated addresses to mark verified in `KycGate` |
| `REFUND_REQUIRED_GAS` | No (default 250,000) | Teleporter gas for a refund delivered on C-Chain |
| `ROUTESCAN_API_KEY` | No (default `verifyContract`) | Routescan needs no key; its Foundry guide passes the literal `verifyContract` |

**Deploy the one-way bridge** (what runs live; every step is a dry run unless `--broadcast` is added; copy each new address into `.env` before the next step):

```bash
cd contracts
script/deploy/deploy.sh kyc            # L1: KycGate                       -> KYC_GATE
script/deploy/deploy.sh ow-book        # L1: InvoiceBook (Rail.Minter)     -> INVOICE_BOOK
script/deploy/deploy.sh ow-minter      # L1: UlakMinter                    -> ULAK_MINTER
script/deploy/deploy.sh ow-set-minter  # L1: InvoiceBook.setMinter (once)
script/deploy/deploy.sh ow-mint-enable # L1: nativeMinter.setEnabled(UlakMinter), only from role None
script/deploy/deploy.sh ow-gateway     # Fuji: UlakGateway (minter and book as immutables) -> ULAK_GATEWAY
script/deploy/deploy.sh ow-set-gateway # L1: UlakMinter.setGateway (once)
script/ops/access.sh grant <seller>    # KYC + txAllowList; buyers need only KYC
script/deploy/deploy.sh ow-collateral  # Fuji: lock USDC for the L1 supply that is not backed yet (prints every term)
script/deploy/deploy.sh ow-relayer-config --broadcast && ../relayer/run.sh   # relay only messages from the gateway
script/deploy/deploy.sh ow-verify      # Routescan source verification of UlakGateway
script/deploy/deploy.sh ow-l1-bytecode # L1 contracts: on-chain code == local anvil deploy of the same source
script/deploy/deploy.sh ow-status      # read-only: wiring, roles, locked vs. minted, relayer balance
cd .. && scripts/preflight.sh          # before a demo: relayer up, balances, validator, every payment delivered
relayer/deliver.sh <fuji pay tx>       # deliver a payment sent while the relayer was down
```

**Tests:** from `contracts/` (after `git submodule update --init --recursive`):

```bash
forge test                      # unit tests + Fuji fork test (uses FUJI_RPC_URL, falls back to the public RPC)
forge test --isolate --match-contract 'ReceiveTokensGasTest|RemoteDeliveryGasTest' -vv   # ICTT gas sizing: recipientGasLimit 162,000, requiredGasLimit 310,000
forge test --isolate --match-contract PayRouterGasForkTest -vv   # gas of one PayRouter.pay on Fuji (real ERC20TokenHome + Teleporter)
FOUNDRY_PROFILE=ci forge test   # fuzz 10,000 runs, invariants 512 runs x depth 500 (about 2 minutes)
forge coverage --report summary --no-match-coverage '(test|script|lib)/' --no-match-test 'test_Gas_'
forge test --isolate --match-contract OneWayGasTest -vv                 # MIN_REQUIRED_GAS: worst UlakMinter path 199,367 + 30% -> 260,000
forge test --isolate --match-contract OneWayDeliveryBudgetForkTest -vv  # relayer cost per L1 delivery (forks the live L1; needs L1_RPC_URL)
```

**One-way bridge tests** (170 tests in total pass with `FUJI_RPC_URL` and `L1_RPC_URL` set; `src/` coverage 100% of lines, statements, branches and functions, re-measured on 2026-12-05 with `forge coverage --no-match-test test_Gas_`, because coverage instrumentation changes the gas the `test_Gas_*` measurements assert):
- `UlakGateway.fork.t.sol` (19): real Fuji USDC and real Fuji TeleporterMessenger; the `SendCrossChainMessage` fields, USDC locked, nonce binding, salt, expiry, wrong signer, reuse, a Teleporter revert leaves the authorization unspent, collateral, no owner exit, release only from the L1 releaser.
- `OneWayIntegration.fork.t.sol` (7): two real TeleporterMessengers end to end: partial, full and over-payment, unverified buyer, a foreign sender, and two failed deliveries completed with `retryMessageExecution`.
- `ContractsDeep.t.sol` (17, no RPC needed): added by the QA pass after mutation testing (docs/audit/contracts-deep.md): every `UlakGateway` exit check without a fork, owner-only and reentrancy modifiers, events never asserted before; `test/halmos/UlakHalmos.t.sol` holds 9 symbolic properties for Halmos.
- `UlakMinter.t.sol` (21), `OneWay.invariant.t.sol` (4 invariants), `OneWayGas.t.sol` (3), `OneWayVectors.fork.t.sol` (writes `test/vectors/oneway-vectors.json`, which `frontend/src/lib/pay.oneway.test.ts` reproduces).
- **Mocked in the tests:** the Warp precompile (`test/mocks/MockWarp.sol`; a fork has no precompiles, they are native code in avalanchego) and the nativeMinter precompile. The live demo in §3.2 uses the real ones.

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
npm test            # vitest, 190 tests (+3 skipped, documented): payment vectors, amount parsing, /api/pay and /api/l1, journey, CSV, bridge decoding, headers
npm run typecheck
npm run build
npm run abi         # regenerate src/abi from the Foundry build (needs forge; output is committed)
```

End-to-end tests (Playwright, in `e2e/`, its own package so the frontend build is unchanged): `cd e2e && npm ci && npx playwright install chromium`; start the proxy (`node rpc-proxy.mjs`, upstream from `L1_RPC_URL`); build the frontend with `NEXT_PUBLIC_FUJI_RPC_URL=http://127.0.0.1:8645/fuji NEXT_PUBLIC_L1_RPC_URL=http://127.0.0.1:8645/l1` and `next start -p 3100` it with `FUJI_RPC_URL` and `L1_RPC_URL` set to the same two URLs; then `E2E_BASE_URL=http://127.0.0.1:3100 npx playwright test --project chromium`. They talk to the chains only through `e2e/rpc-proxy.mjs` (a record/replay JSON-RPC proxy with a per-chain rate limit, so a test run cannot trigger the managed L1 node's 429); a guard fails any test that reaches an RPC directly. `@live` tests send real testnet transactions and are excluded by default. `@fork` tests (the pay panel's focus while signing) need a build against local anvil forks with an open invoice; the setup is in the header of `e2e/tests/fork-focus.spec.ts`.

Environment variables are listed in `frontend/.env.example`. Public ones (`NEXT_PUBLIC_*`) are inlined into the browser bundle at build time; the only secret is `PLATFORM_PRIVATE_KEY`, read by `/api/pay` on the server (`src/server/platform.ts`, guarded by `server-only`).

| Variable | Required | What it is for |
|---|---|---|
| `NEXT_PUBLIC_FUJI_RPC_URL` | No (default public Fuji RPC) | Reads on C-Chain (receipts, USDC domain and balance) |
| `NEXT_PUBLIC_L1_RPC_URL` | Yes for L1 views | Ulak L1 RPC; its path holds only the public blockchain ID |
| `NEXT_PUBLIC_BRIDGE_MODE` | Yes (`oneway` is live) | `oneway`: pays through `UlakGateway`, refunds show as queued, the ops page shows the proof of backing. `ictt`: PayRouter |
| `NEXT_PUBLIC_KYC_GATE` / `NEXT_PUBLIC_INVOICE_BOOK` / `NEXT_PUBLIC_ULAK_GATEWAY` / `NEXT_PUBLIC_ULAK_MINTER` | After deploy | Contract addresses (live values in `frontend/.env.example`); empty means the page shows "Not deployed yet" |
| `NEXT_PUBLIC_PAY_ROUTER` / `NEXT_PUBLIC_TOKEN_HOME` / `NEXT_PUBLIC_NATIVE_TOKEN_REMOTE` | ictt only | Not deployed |
| `NEXT_PUBLIC_INVOICE_BOOK_DEPLOY_BLOCK` | After deploy | First L1 block scanned for invoice events |
| `NEXT_PUBLIC_L1_LOGS_CHUNK` | No (default 2,000) | Blocks per `eth_getLogs` request on the L1 |
| `PLATFORM_PRIVATE_KEY` | For `/api/pay` | Server-only, Fuji-only key that sends `pay` to the configured contract; mark it Sensitive on Vercel |
| `FUJI_RPC_URL` / `L1_RPC_URL` | No | Server-side RPC overrides for `/api/pay`; `L1_RPC_URL` is also the node behind `/api/l1` (default `NEXT_PUBLIC_L1_RPC_URL`) |

**Vercel:** import the repo, set **Root Directory = `frontend`**, framework Next.js, and add the variables above. `/api/pay` returns the transaction hash as soon as it is broadcast (no receipt wait); the browser follows the receipt and the L1 delivery itself.

**Limits the frontend works around:**
- The public Fuji RPC answers `eth_getLogs` for at most 100 blocks, so the app never scans C-Chain history. A payment is tracked from its tx hash (kept in the URL as `?tx=` and in localStorage).
- L1 log scans go in chunks from the InvoiceBook deploy block and never ask past the head, which the node rejects.
- The USDC EIP-712 domain uses chainId 43113, so the wallet is switched to Fuji before signing. The L1 (362699, native USDC with 18 decimals) is added with `wallet_addEthereumChain` when the wallet does not know it.
- `/api/pay` checks the invoice on the L1 before it spends the buyer's authorization: Open or Partial, same seller, amount ≤ open balance, buyer and seller KYC-verified. Refunds cannot reach C-Chain yet, so a payment that would only be refunded is refused up front.
- The rate limit (10 requests per minute per IP) and the send lock for the platform key are in memory, per server instance.
- The managed L1 node answers HTTP 429 after a burst of requests from one IP (about 20), and its 429 has no CORS header, so a browser sees a CORS error. Every L1 read in the browser therefore goes through `/api/l1` (`src/server/l1-read.ts`): read methods only (`eth_call`, `eth_getLogs`, `eth_getTransactionReceipt`, `eth_getTransactionByHash`, `eth_blockNumber`, `eth_getBalance`, `eth_getBlockByNumber`, `eth_chainId`), JSON-RPC batches from viem, a cache (10 s for head-dependent answers, 10 minutes for answers fixed by a block at or below the head and for found receipts), identical requests joined, calls to the node paced (burst 10, then 4 per second), and on a 429 a retry with backoff; while the node refuses, the last answer (at most 10 minutes old) is served. Simulations before a write are never cached. The wallet sends transactions with the chain's own RPC, never through `/api/l1`. Per server instance, like the other limits; 600 requests per minute per IP.
- L1 transaction links open the app's own `/l1/tx/<hash>` page, which reads the receipt from the L1. Builder Hub (`https://build.avax.network/explorer/fuji/362699/…`) is a secondary link: the L1 is not in its chain registry, so it resolves only for a visitor who added the L1 in Builder Console; others see "Chain Not Found" (`src/config/chains.ts`).

## 12. Project structure

```text
.
├── contracts/      Solidity (UlakGateway, UlakMinter, InvoiceBook, KycGate, PayRouter), Foundry tests, deploy and ICTT scripts
├── frontend/       Next.js app: pay page, seller dashboard, ops page, /l1/tx, /api/pay, /api/l1
├── relayer/        icm-relayer config, run.sh, deliver.sh, watchdog.sh (relayer/README.md)
├── scripts/        preflight.sh, check-submission.mjs
├── e2e/            Playwright suite, RPC record/replay proxy, invariants script (own package)
├── docs/           assets (screenshots) and audit/ (the final QA pass: findings, decisions, evidence)
└── hackathon.json  facts for the jury and the judge tool
```

## 13. What works, what does not

<!-- We want a real, live product. Mock data only for a feature that cannot run live yet, and always declared here and in hackathon.json → mocked. Claiming mocked parts as real costs more than declaring them. -->

| Feature | Status | Notes |
|---|---|---|
| Invoice → buyer signs once → USDC locked on C-Chain → paid on the L1 | ✅ Working, live | Invoice 1 (1.00 USDC) paid 0.60 + 0.40 on 2026-12-04; each relayer delivery took 2–4 s (§3.2) |
| Gasless payment for the buyer (EIP-3009, platform submits) | ✅ Working | One USDC signature on Fuji; `/api/pay` checks the invoice and KYC on the L1 before it spends it |
| C-Chain → L1 bridge (`UlakGateway` → ICM → `UlakMinter` → `InvoiceBook`) | ✅ Working, live | Our `icm-relayer`, Fuji → L1 only, only messages from the gateway. Signed by the Primary Network validators (`requirePrimaryNetworkSigners: true`) |
| USDC as the L1 gas token, fully backed | ✅ Working | Genesis left 5 native spendable (999,995 of 1,000,000 sent to `0x…dEaD` in L1 tx `0xc18685f45f06514245ddd8096d7a3102a63919dc7d361029eca222108ff02d18`, 0.000053 burnt as fees before the treasury became the fee recipient). 4.999947 USDC of collateral locked in `UlakGateway` (Fuji tx `0x24bf9cae…`, rounded up); every later unit is minted against a payment. Ops page and `deploy.sh ow-status` show locked ≥ supply |
| On-chain proof on the landing page and /ops (locked on C-Chain, supply on Ulak, fees to treasury) | ✅ Working, live reads | `UlakGateway.totalLockedUsdc6` on Fuji; L1 supply = genesis alloc + nativeMinter mints − `0x…dEaD` − burnt fees (same formula as `deploy.sh ow-collateral`); treasury = balance of `rewardManager.currentRewardAddress()`. The sentence is derived from the numbers. The landing's receipt is labelled "Example receipt" and is not a real invoice. |
| Partial payments, overpayment and unverified-buyer refunds queued, seller payout | ✅ Working | Seller withdraws native USDC on the L1 ("Paid out on Ulak L1.") |
| KYC provider | 🧪 Mocked | KYC is approved manually by the operator on testnet (`KycGate.setVerified`, `ops/access.sh`) |
| Refunds and seller cash-out back to C-Chain | ❌ Not available (known constraint, not a mock) | No L1 → C-Chain path today (§15). A refund needs an L1 → C-Chain message, which the managed validator cannot sign yet. Refunds wait in the `InvoiceBook` queue with their backing, and `InvoiceBook.refund` reverts `RefundBridgeUnavailable` in this version (§8.1); the UI says "Queued: returns when the C-Chain exit opens." Roadmap: the exit comes with the next `InvoiceBook` version once L1 → C-Chain relaying works. `UlakGateway` is ready for it: it releases USDC on a message from an L1 releaser (`setL1Releaser`), which is not set yet |
| ICTT rail (`PayRouter`, `InvoiceBook` native rail, `ictt.sh`) | 🟡 Built and tested, not deployed | Needs L1 → C-Chain relaying for `registerWithHome` and refunds; kept for the roadmap |
| Failed delivery (out of gas, minter not enabled) | ✅ Handled | Teleporter stores it as failed and anyone can run `retryMessageExecution` on the L1; tested in `OneWayIntegration.fork.t.sol`, never needed live |
| Warp precompile | 🧪 Mocked in fork tests only | `MockWarp` stands in for the precompile in Foundry (a fork has no precompiles); the live demo used the real Warp |
| nativeMinter admin | ✅ Kept on purpose (emergency stop) | The deployer stays Admin so it can disable `UlakMinter` (`setNone`) if a bug shows up. It could also mint without backing, which the public backing check would show. On mainnet: a multisig (§8.1) |
| Relayer health endpoint | 🟡 Reports down | `/health` returns 503 because `network-all` also tracks the L1 subnet, whose validator the relayer cannot reach (0/100 stake). `relayers-all` is up and deliveries are not affected: C-Chain messages are signed by the Primary Network. `scripts/preflight.sh` checks `relayers-all` |
| Payment sent while the relayer is down | ✅ Recovered automatically by the watchdog, tested live | The relayer starts from the chain head (`process-missed-blocks: false`, needed because its 200-block catch-up exceeds the public Fuji RPC's 100-block limit), so it does not pick such a payment up on restart. Until 2026-12-05 the same 200-block request, sent after a WebSocket drop and on an hourly catch-up, made the relayer restart itself about once an hour (QA finding SF-1, §8.1). Its Fuji source now points at an RPC that accepts 200-block ranges (publicnode; rollback command in relayer/README.md), and the watchdog stays on `api.avax-test.network` as an independent backup. `caffeinate -s` keeps the Mac awake only on AC power: keep it plugged in during the jury window. A 429 from the managed L1 RPC during a normal delivery can do the same: the relayer retries 5 times without delay, exits and restarts from the head. **During the demo `caffeinate -s relayer/watchdog.sh` runs**: every 60 s it restarts the relayer if it is down and delivers every payment not received on the L1 with `relayer/deliver.sh` (the relayer's `/relay` API), reading the L1 at most once every 10 s and waiting on 429. Tests on 2026-12-04: invoice 2 paid with the relayer stopped, delivered by `deliver.sh` (Fuji `0x86c00940…` → L1 `0xb45f7e0d…`); invoice 3 paid with the relayer stopped, the watchdog restarted the relayer and delivered it itself (Fuji `0xbcee93a1…` → L1 `0x72e4911b…`). Both invoices Paid. Details and timeline in relayer/README.md |
| L1 explorer and source verification | 🟡 Partial | Builder Hub explorer pages open only for visitors who added the L1; no verifier for the L1, so `deploy.sh ow-l1-bytecode` compares the on-chain code with the source |
| L1 validator uptime | 🟡 Needs a top-up | One managed validator; its P-Chain balance (223,192,192 nAVAX at 512 nAVAX/s on 2026-12-04) lasts until about 2026-12-09 |

**Known limitations:** Money moves one way: payments in, payouts on the L1. A buyer's refund and a seller's cash-out to C-Chain wait until an L1 → C-Chain path exists; refunds are queued meanwhile and the exit arrives with the next `InvoiceBook` version. One validator and one relayer (ours); a payment the relayer misses (relayer down, or an L1 rate limit during delivery) is delivered by `relayer/watchdog.sh` within about a minute, or by hand with `relayer/deliver.sh`. KYC is a manual list. The nativeMinter admin is a single key (kept as the emergency stop; a multisig on mainnet).

**Next steps (roadmap):**
1. **Open the C-Chain exit.** Run our own L1 validator with a reachable staking port (or use the Builder Console managed relayer once [ava-labs/builders-hub#4761](https://github.com/ava-labs/builders-hub/issues/4761) is fixed), so L1 → C-Chain messages can be signed and relayed.
2. **Then the originally planned ICTT rail:** `ERC20TokenHome` on C-Chain → `NativeTokenRemote` on the L1 with `sendAndCall` (`PayRouter`, `InvoiceBook` native rail, `contracts/script/ictt/ictt.sh` and its checklist are built and tested), with refunds back to the buyer's C-Chain USDC. Alternatively keep the gateway and add the L1 releaser contract (`UlakGateway.setL1Releaser`) that burns native USDC and releases the locked USDC on C-Chain. Either way the refund exit ships with the next `InvoiceBook` version, once Avalanche's L1 → C-Chain relaying works for our L1.
3. Move the nativeMinter admin (the emergency stop) to a multisig, add validators, and replace the manual KYC with a provider.

## 14. Team

| Name | Role in this project | GitHub | Contact (X / LinkedIn) |
|---|---|---|---|
| Yakup Bozkurt | Full-stack (solo team) | [Nghtphl](https://github.com/Nghtphl) | TODO |

**After the hackathon:** Yes. Next steps: open the L1 → C-Chain direction (refund and exit, §13), replace the manual KYC with a provider, and run a pilot with a few exporters.

## 15. Anything else

### For the jury: what we hit, and why the live path is one-way

**The plan** was Avalanche ICTT: `ERC20TokenHome` (USDC) on Fuji C-Chain → `NativeTokenRemote` on our L1, so that USDC becomes the L1's gas token, with `sendAndCall` paying the invoice and refunds going back to the buyer's C-Chain USDC. ICTT needs messages in **both** directions: the remote must first `registerWithHome` (an L1 → C-Chain message), and refunds travel L1 → C-Chain.

**What we hit, in order (2026-12-04):**
1. **Our relayer crash-looped on start.** icm-relayer v1.8.4 catches up missed blocks with `eth_getLogs` over 200 blocks, and the public Fuji RPC allows at most 100. It restarted 752 times and got our IP rate-limited by Cloudflare (1015). Fixed with `process-missed-blocks: false` (relayer/README.md).
2. **L1 → C-Chain messages cannot be signed.** A message from the L1 needs BLS signatures from the L1's validators. Our only validator is a Builder Console managed node: its staking port is not reachable, it is not in the Fuji API node's `info.peers`, and the managed-nodes info API answers with a Cloudflare HTML page. The relayer connects to 0 of 100 stake.
3. **The other ways to get those signatures failed too:** the Warp API on the managed RPC answers `-32601` (method not found); the Glacier signature aggregation API returned HTTP 500 for every message; the Builder Console managed testnet relayer fails with `Unexpected token '<', "<!DOCTYPE "... is not valid JSON` (open issue [ava-labs/builders-hub#4761](https://github.com/ava-labs/builders-hub/issues/4761)).

**Why one-way works:** the L1's Warp config has `requirePrimaryNetworkSigners: true`, so a message **from** C-Chain is signed by the Fuji Primary Network validators, which the relayer reaches (icm-relayer `relayer/application_relayer.go`, signing subnet selection). So we kept the direction that works and dropped the need for the other one: `UlakGateway` locks the USDC on C-Chain, `UlakMinter` mints the same amount on the L1 with the `nativeMinter` precompile and pays the invoice. Before deploying we checked this in source, measured the worst delivery gas and the relayer's budget, and then proved it live (§3.2).

**What we kept:** the ICTT contracts, tests and scripts are in the repo unchanged (`PayRouter`, `InvoiceBook` native rail, `contracts/script/ictt/`), and `UlakGateway` already has the release hook for an L1 contract. When L1 → C-Chain relaying works, the roadmap in §13 turns the exit on.

## 16. License

MIT, see [LICENSE](LICENSE).

---

<sub>Built at the DeFi Hackathon by 4Vision × Team1 Türkiye. Started from the DeFi Hackathon template, based on the <a href="https://github.com/Team1-Turkiye/hackathon-template">Team1 Türkiye hackathon template</a>.</sub>
