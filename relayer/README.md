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
relayer/deliver.sh <tx> # deliver a payment sent while the relayer was down (see below)
caffeinate -s relayer/watchdog.sh  # during a demo: restarts the relayer, delivers missed payments
scripts/preflight.sh    # pre-demo check: relayer, balances, validator, undelivered payments
```

## Live status (2026-12-04)

- Relays only messages whose origin sender is `UlakGateway` (`allowed-origin-sender-addresses`,
  written by `contracts/script/deploy/deploy.sh ow-relayer-config`).
- Delivered the two demo payments (README §3.2) in 2–4 seconds each: "Created signed message" →
  "Delivered message to destination chain".
- `GET /health` (port 8080) returns **503**: its `network-all` check covers every tracked subnet,
  including the L1's, and the relayer cannot reach the L1 validator (0/100 stake, see below).
  `relayers-all` is `up`, and C-Chain → L1 delivery does not need the L1 validator, so this does
  not affect payments. `scripts/preflight.sh` reads `relayers-all` and the last delivery instead.
- Budget: one delivery costs at most 803,092 gas on the L1 (upper bound,
  `OneWayDeliveryBudget.fork.t.sol`). The two live deliveries used 456,690 and 383,693 gas at
  1 gwei (0.00084 native together), so the 0.5 native covers several hundred deliveries.

## Missed blocks are not processed: deliver them by hand

`process-missed-blocks` is `false`. On start, icm-relayer v1.8.4 catches up with `eth_getLogs` over
200 blocks at a time (`MaxBlocksPerRequest = 200` in `vms/evm/subscriber.go`), and the public Fuji
RPC answers at most 100 blocks. With catch-up on, the relayer exited on every start and restarted
752 times on 2026-12-04, hitting the public RPC each time until it rate-limited us. With it off, the
relayer starts from the chain head ("processed-missed-blocks set to false, starting processing from
chain head" in the log), so **a payment sent while the relayer is down is not picked up later**.
The USDC stays locked in `UlakGateway` and the message stays on Fuji; nothing is lost, it is late.

**Still restarts about once an hour (found 2026-12-05, son_rotus SF-1).** `process-missed-blocks: false` only
sets where processing starts. v1.8.4 asks for a 200-block `eth_getLogs` range again on every
WebSocket reconnect and on an hourly catch-up (`relayer/listener.go`, `vms/evm/subscriber.go`), the
public Fuji RPC rejects it ("block range too large"), the relayer exits and Docker restarts it from
the chain head. Eleven restarts were counted by 2026-12-05 04:45 UTC; since 22:26 UTC they come almost exactly once an hour (01:44, 02:44, 03:45, 04:45). A payment sent inside the restart window (13 s to 22 min) is skipped:
`watchdog.sh` delivers it, normally within about two minutes. No relayer config key prevents it. The
only lever is a Fuji RPC that accepts 200-block ranges for `source-blockchains[0].rpc-endpoint`: check a
candidate with `eth_getLogs` over 200 blocks first, then change `config.json` and restart the relayer
(it is bind-mounted from the `~/Projects/ulak` checkout, so editing that file there goes live within
the hour). Until then keep the watchdog running and the Mac on AC power (`caffeinate -s` does not keep
a Mac on battery awake).

**Verified candidate (2026-12-05, one request each, read-only):** `https://avalanche-fuji-c-chain-rpc.publicnode.com`
answered a 200-block and a 2,000-block `eth_getLogs` on the TeleporterMessenger (the 2,000-block range
returned the two QA payments' messages), and `wss://avalanche-fuji-c-chain-rpc.publicnode.com` accepted
`eth_subscribe newHeads`. The others tried did not qualify: dRPC (free plan caps ranges at 100 blocks),
Blast API (shut down), Ankr and BlockPI (API key required), Omniatech (HTTP 521). 
**Switched on 2026-12-05 08:44 UTC** (operator decision). `config.json` `source-blockchains[0]` now uses
`https://avalanche-fuji-c-chain-rpc.publicnode.com` and `wss://avalanche-fuji-c-chain-rpc.publicnode.com`;
nothing else changed. `watchdog.sh` and `deliver.sh` read Fuji from `FUJI_RPC_URL` in `.env`
(`api.avax-test.network`), so the recovery path does not depend on publicnode. Verification: a live
0.01 USDC payment (invoice 5; Fuji `0x50cf06999c651ab9d2b98dfa221df0cb765267980092da49280b1528f2f671c3` →
L1 `0xa1c4c7eab9897007e11c3e98b502745378f609d6a9fb563addb613fd033207b4`) was delivered by the relayer
itself 3 s later by block times, with no watchdog entry. Watched until 09:52 UTC: no restart and no
listener error through the hourly catch-up that ended every previous hour in a restart.

The config file is bind-mounted read-only as a single file, so edit it **in place** (a `jq … > tmp && mv`
gives it a new inode that the running container never sees). Rollback to the previous endpoints:

```bash
cd ~/Projects/ulak/relayer
cat config.json.bak-sf1 > config.json     # in place, keeps the inode
docker restart ulak-icm-relayer
```

**Watchdog restart rules (changed 2026-12-05).** After the Mac woke from sleep at 11:31 UTC, DNS
failed, the relayer exited, and every start got HTTP 429 from the managed L1 node while reading its
config; Docker's restart policy plus the watchdog's `docker start` every minute kept it in that loop
until 11:45. `watchdog.sh` now touches only a container that is stopped or missing, never one that is
running (`/health` answers 503 by design) or `restarting` (Docker handles it), and waits at least
5 minutes between its own starts, doubling up to 30 minutes, back to 5 after 10 healthy minutes.
`relayer/test-watchdog.sh` checks these rules offline with fake `docker`/`curl`.

**Recovery** (tested live on 2026-12-04, see below):

```bash
relayer/run.sh                     # 1. the relayer must be running (its API is on 127.0.0.1:8080)
scripts/preflight.sh               # 2. lists every UlakGateway payment not delivered on the L1
relayer/deliver.sh <fuji pay tx>   # 3. deliver one, by its Fuji tx hash
```

`deliver.sh` reads the Fuji receipt, takes the Teleporter message ID (`SendCrossChainMessage`
topic 1) and the **Warp** message ID (the Warp precompile log, topic 2), exits if the L1 already
received it, and otherwise calls the relayer's own API: `POST /relay` with
`{"blockchain-id": <Fuji C-Chain>, "message-id": <Warp message ID>, "block-num": <Fuji block>}`
(icm-relayer v1.8.4 `relayer/api/relay_message.go`, which fetches the Warp log at that block and
relays it like a live one: Primary Network signatures, delivery to the L1 TeleporterMessenger).
It then waits until `messageReceived` is true on the L1 and checks for `MessageExecuted`. If the
execution failed (for example out of gas), Teleporter has stored the message and anyone can run it
with `retryMessageExecution`; the script says so and exits 2.

**Recovery test, 2026-12-04 (UTC):**

| Step | Result |
|---|---|
| Seller creates invoice 2, 0.01 USDC (L1 tx `0x1d2a2cda4398c88dca85153d274a47054312ad5d13228b148bc278c6d16e6791`) | Open |
| `relayer/run.sh stop`, then the buyer signs 0.01 USDC and the platform sends `UlakGateway.pay` at 18:27:22 (Fuji tx `0x86c0094079e1e6f97113f2fc223f982cfa9f263579cdf8e592c1ccf491212ed4`, Teleporter message `0xe6e8d116…`) | USDC locked; `messageReceived` false on the L1 |
| `relayer/run.sh` at 18:27:33, waited 90 s | **Not picked up** (starts from the chain head) |
| `relayer/deliver.sh 0x86c00940…` at 18:31:59 | Delivered in 6 s: L1 tx `0xb45f7e0d8699573eb4b6aa925e52e7fb1325c586986979862b98e5f7c2cab7e5`, `MessageExecuted`, invoice 2 **Paid** |

**The L1 RPC rate limit.** The managed L1 RPC (`managed-nodes.avax.network`) answers HTTP 429
"Too Many Requests" after a burst of calls; we hit it by polling every 10 s during the test. The
first `/relay` attempt then failed with HTTP 500 ("failed to check if message should be sent: 429"),
because the relayer reads the L1 before it delivers. It worked once the limit cleared (about two
minutes). `deliver.sh` and `preflight.sh` back off and retry on 429; do not poll the L1 in a loop.

**A 429 can also make the running relayer miss a payment.** In icm-relayer v1.8.4 a live delivery is
tried 5 times with no delay between attempts (`maxRetryCount = 5`, `relayer/application_relayer.go`);
if all fail, the error goes to the listener, which stops ("Listener received error",
`relayer/listener.go`), and the process exits ("Relayer exiting with error", `main/main.go`). Docker
restarts it, and it starts from the chain head, so that payment is skipped, exactly as if the
relayer had been down. We have not seen this during a live delivery, but nothing in the relayer
prevents it. The same recovery applies: `scripts/preflight.sh` lists the payment and
`relayer/deliver.sh` delivers it. During a demo, keep other L1 traffic from this machine low
(each open ops page re-reads the backing every 30 s).

## Watchdog (run it during the demo)

```bash
caffeinate -s relayer/watchdog.sh   # foreground; Ctrl-C to stop. -s keeps the Mac awake on AC power
tail -f relayer/watchdog.log        # in another terminal: every action, with UTC time
```

Every 15 s (`WATCHDOG_INTERVAL`; was 60 s until 2026-12-05):
1. **Relayer up?** A stopped container is started again (`docker start`); a removed one is
   started with `relayer/run.sh`; then it waits until the relayer API answers.
2. **Every payment delivered?** It lists `UlakGateway`'s `PaymentSent` events from Routescan's
   public log API (the public Fuji RPC cannot scan history) and, for each payment older than
   20 s (`WATCHDOG_GRACE`, was 45 s; the relayer itself takes 2–5 s) that it has not yet seen delivered,
   reads `messageReceived` on the L1 TeleporterMessenger. If it was not received, it runs
   `relayer/deliver.sh <fuji tx>`. Delivered message IDs are kept in `relayer/.watchdog-delivered`,
   so each payment costs one L1 read, once.
   Worst case for a missed payment: grace 20 s + one 15 s round ≈ 35 s until `deliver.sh` starts
   (+ up to 10 s if the L1 read has to wait its turn, + about 15 s for the delivery itself).
   Routescan's index can lag behind the chain; that delay is not in these numbers.
3. **The L1 RPC limit.** All L1 reads of the watchdog and `deliver.sh` go through `relayer/l1.sh`:
   at most one call every 10 s (`L1_MIN_GAP`), and after an error (HTTP 429 or other) it waits 30,
   60, then 120 s before trying again. The relayer's own L1 calls are not counted.
4. **Routescan cache.** A request with `toBlock=latest` came back from cache without the newest
   payment for at least 12 minutes. The watchdog (and `scripts/preflight.sh`) asks up to the
   current Fuji block instead, and checks that the listed payments add up to
   `UlakGateway.totalPaidUsdc6`; if not, it logs that Routescan is behind.

Runtime files (`watchdog.log`, `.watchdog-delivered`, `.l1-last-call`) are git-ignored
(`relayer/.gitignore`).

**Watchdog test, 2026-12-04 (UTC):**

| Time | What happened |
|---|---|
| | Seller creates invoice 3, 0.01 USDC (L1 tx `0x856c2b56b66a04f12662ae555441fb21564ef55dcc5a8cca47b803f57d560a7f`) |
| 18:44:11 | `relayer/run.sh stop` |
| 18:44:15 | Buyer signs 0.01 USDC; the platform sends `UlakGateway.pay` (Fuji tx `0xbcee93a18fd4b9d9d965c0c6f217cd46ea539c313a01fa8039885770083fc35b`, Teleporter message `0x84af45ce…`) |
| 18:44–18:56 | First watchdog runs, two bugs found and fixed: it did not recognise a removed container (`docker inspect` prints an empty line), and Routescan's cached `toBlock=latest` answer did not list the payment. The relayer restarted at 18:49 from the chain head and did not pick the payment up |
| 18:57:47 | `relayer/run.sh stop` again; fixed watchdog started 18:57:51 |
| 18:58:17 | Watchdog: "relayer container is gone: starting it", relayer API up |
| 18:58:20 | Watchdog: "NOT DELIVERED after 846s: Fuji tx 0xbcee93a1…: running relayer/deliver.sh" |
| 18:58:54 | Watchdog: "recovered". L1 delivery tx `0x72e4911b62df658394cb8713050df8f902004bf5a40a4eec74261f6cbded90e2` (block 23), `MessageExecuted`, invoice 3 **Paid** |

## Known problem

To relay **L1 → C-Chain** the relayer must collect BLS signatures from the L1 validators over
P2P (staking port 9651). The L1's only validator (`NodeID-DoVSKN9mmH3KHtwvLmqaY2qX8EFxnzAyS`,
weight 100, active on the P-Chain) is a Builder Console managed node. The public Fuji API node's
`info.peers` does not list it, and the `managed-nodes.avax.network` info API answers with a
Cloudflare HTML page, so we have no IP for it. The relayer connects to 0 of 100 stake for the L1
and does not get past startup. The Avalanche docs give the same symptom and cause ("The
aggregator cannot connect to the validators", validator-manager/registration-flow): the staking
port is not reachable, and the fix is on the validator side.
