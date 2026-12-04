# ICM relayer (Fuji C-Chain ↔ Ulak L1)

Our own [icm-relayer](https://github.com/ava-labs/icm-services) `v1.8.4` (Docker image
`avaplatform/icm-relayer:v1.8.4`). It relays TeleporterMessenger v1
(`0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf`) messages **one way, Fuji C-Chain → Ulak L1**.
The L1's warp config has `requirePrimaryNetworkSigners: true`, so these messages are signed by
the Primary Network validators, which the relayer reaches. L1 → C-Chain messages (for example
`registerWithHome`) are not relayed; see "Known problem" below.

| Chain | Subnet ID | Blockchain ID |
|---|---|---|
| Fuji C-Chain | `11111111111111111111111111111111LpoYY` | `yH8D7ThNJkxmtkuv2jgBa4P1Rn3Qpr4pPr7QYNfcdoS6k6HWp` |
| Ulak L1 (chain ID 362699) | `2trTwiC4SQFZd9mNEr3juqUSzkC1y73qEWqSPMQjHnFejoQ6CP` | `Aa4ibAsZfzrEXtDa13xEYiF7PA4iAZd5ARb16jrjixTxGvjBk` |

- `config.json` has no key. `run.sh` reads `RELAYER_PRIVATE_KEY` from `../.env` and passes it as
  `ACCOUNT_PRIVATE_KEY`.
- State lives in the Docker volume `ulak-icm-relayer-data` (the image runs as UID 1001).

```bash
relayer/run.sh          # start (detached, restarts unless stopped)
relayer/run.sh logs     # follow logs
relayer/run.sh stop     # stop and remove
```

## Live status (2026-12-04)

- Relays only messages whose origin sender is `UlakGateway` (`allowed-origin-sender-addresses`,
  written by `contracts/script/deploy/deploy.sh ow-relayer-config`).
- Delivered the two demo payments (README §3.2) in 2–4 seconds each: "Created signed message" →
  "Delivered message to destination chain".
- `GET /health` (port 8080) returns **503**: its `network-all` check covers every tracked subnet,
  including the L1's, and the relayer cannot reach the L1 validator (0/100 stake, see below).
  `relayers-all` is `up`, and C-Chain → L1 delivery does not need the L1 validator, so this does
  not affect payments. Watch the logs (`relayer/run.sh logs`), not `/health`.
- Budget: one delivery costs at most 803,092 gas on the L1 (upper bound,
  `OneWayDeliveryBudget.fork.t.sol`). The two live deliveries used 456,690 and 383,693 gas at
  1 gwei (0.00084 native together), so the 0.5 native covers several hundred deliveries.

## Missed blocks are not processed

`process-missed-blocks` is `false`. On start, icm-relayer v1.8.4 catches up with `eth_getLogs` over
200 blocks at a time (`MaxBlocksPerRequest = 200` in `vms/evm/subscriber.go`), and the public Fuji
RPC answers at most 100 blocks. With catch-up on, the relayer exited on every start and restarted
752 times on 2026-12-04, hitting the public RPC each time until it rate-limited us. With it off, the
relayer starts from the chain head: a message sent while the relayer is down is not picked up later
and has to be relayed by hand.

## Known problem

To relay **L1 → C-Chain** the relayer must collect BLS signatures from the L1 validators over
P2P (staking port 9651). The L1's only validator (`NodeID-DoVSKN9mmH3KHtwvLmqaY2qX8EFxnzAyS`,
weight 100, active on the P-Chain) is a Builder Console managed node. The public Fuji API node's
`info.peers` does not list it, and the `managed-nodes.avax.network` info API answers with a
Cloudflare HTML page, so we have no IP for it. The relayer connects to 0 of 100 stake for the L1
and does not get past startup. The Avalanche docs give the same symptom and cause ("The
aggregator cannot connect to the validators", validator-manager/registration-flow): the staking
port is not reachable, and the fix is on the validator side.
