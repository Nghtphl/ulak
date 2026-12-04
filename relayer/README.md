# ICM relayer (Fuji C-Chain ↔ Ulak L1)

Our own [icm-relayer](https://github.com/ava-labs/icm-services) `v1.8.4` (Docker image
`avaplatform/icm-relayer:v1.8.4`). It relays TeleporterMessenger v1
(`0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf`) messages both ways:

| Chain | Subnet ID | Blockchain ID |
|---|---|---|
| Fuji C-Chain | `11111111111111111111111111111111LpoYY` | `yH8D7ThNJkxmtkuv2jgBa4P1Rn3Qpr4pPr7QYNfcdoS6k6HWp` |
| Ulak L1 (chain ID 362699) | `2trTwiC4SQFZd9mNEr3juqUSzkC1y73qEWqSPMQjHnFejoQ6CP` | `Aa4ibAsZfzrEXtDa13xEYiF7PA4iAZd5ARb16jrjixTxGvjBk` |

- `config.json` has no key. `run.sh` reads `RELAYER_PRIVATE_KEY` from `../.env` and passes it as
  `ACCOUNT_PRIVATE_KEY`.
- State lives in `storage/` (gitignored).

```bash
relayer/run.sh          # start (detached, restarts unless stopped)
relayer/run.sh logs     # follow logs
relayer/run.sh stop     # stop and remove
```

## Known problem

To relay **L1 → C-Chain** the relayer must collect BLS signatures from the L1 validators over
P2P (staking port 9651). The L1's only validator (`NodeID-DoVSKN9mmH3KHtwvLmqaY2qX8EFxnzAyS`,
weight 100) is a Builder Console managed node. It is not in the Fuji peer list and its IP is not
published, so the relayer connects to 0 of 100 stake and never gets past startup.
