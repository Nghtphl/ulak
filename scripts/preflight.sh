#!/usr/bin/env bash
# Pre-demo check for the live one-way bridge. Read-only: sends no transaction.
#
#   scripts/preflight.sh
#
# 1. Relayer: container up, /health, log errors; last delivery read from the L1 (MessageExecuted).
# 2. Relayer L1 balance, in deliveries left (803,092 gas each, the measured upper bound).
# 3. Platform key's Fuji AVAX (it pays the gas of every UlakGateway.pay).
# 4. L1 validator balance on the P-Chain and when it runs out at the current fee.
# 5. Every UlakGateway payment (PaymentSent, from Routescan's public log API) delivered on the
#    L1? Paid on C-Chain == minted on the L1? Undelivered ones get a relayer/deliver.sh line.
# Exit code: 0 all OK (warnings allowed), 1 if a check failed.
set -uo pipefail
cd "$(dirname "$0")/.."
set -a; . ./.env; set +a

FUJI=${FUJI_RPC_URL:-https://api.avax-test.network/ext/bc/C/rpc}
L1=${L1_RPC_URL:?L1_RPC_URL is not set in .env}
P_CHAIN=https://api.avax-test.network/ext/bc/P
ROUTESCAN=https://api.routescan.io/v2/network/testnet/evm/43113/etherscan/api
L1_SUBNET=${L1_SUBNET_ID:-2trTwiC4SQFZd9mNEr3juqUSzkC1y73qEWqSPMQjHnFejoQ6CP}
TELEPORTER=0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf
CONTAINER=ulak-icm-relayer
DELIVERY_GAS=803092 # OneWayDeliveryBudget.fork.t.sol, upper bound per delivery

fails=0; warns=0
ok()   { printf '  \033[32mOK\033[0m    %s\n' "$*"; }
warn() { printf '  \033[33mWARN\033[0m  %s\n' "$*"; warns=$((warns + 1)); }
fail() { printf '  \033[31mFAIL\033[0m  %s\n' "$*"; fails=$((fails + 1)); }
# The managed L1 RPC answers 429 after a few calls per second: back off and retry.
l1() {
  local out
  for wait in 0 5 15 30; do
    sleep "$wait"
    out=$(cast "$@" --rpc-url "$L1" 2>/dev/null) && { echo "$out"; return 0; }
  done
  return 1
}
fmt() { awk -v w="$1" -v d="$2" 'BEGIN { printf "%.*f", d, w }'; }

echo "== 1. Relayer"
if [ "$(docker inspect -f '{{.State.Running}}' "$CONTAINER" 2>/dev/null)" = "true" ]; then
  started=$(docker inspect -f '{{.State.StartedAt}}' "$CONTAINER" | cut -c1-19)
  ok "container $CONTAINER running since $started UTC (restarts: $(docker inspect -f '{{.RestartCount}}' "$CONTAINER"))"
  health=$(curl -s -m 5 http://127.0.0.1:8080/health || true)
  if [ "$(jq -r '.details["relayers-all"].status // empty' <<<"$health" 2>/dev/null)" = "up" ]; then
    ok "/health relayers-all up (network-all is down by design: the L1 validator is unreachable over P2P, not needed for Fuji -> L1)"
  else
    fail "/health: relayers-all not up: $(head -c 200 <<<"$health")"
  fi
  logs=$(docker logs "$CONTAINER" 2>&1)
  errs=$(grep '"level":"error"' <<<"$logs" | grep -v -c "Not enough connected stake for subnet")
  [ "$errs" -eq 0 ] && ok "no unexpected errors in the log" || warn "$errs error lines in the log (besides the known L1 stake one): relayer/run.sh logs"
else
  fail "container $CONTAINER is not running: relayer/run.sh"
fi

# Last delivery, from the chain (survives relayer restarts): latest MessageExecuted of the L1
# TeleporterMessenger in the last 2,000 L1 blocks (the L1 only makes a block per transaction).
if head=$(l1 block-number); then
  from=$(( head > 2000 ? head - 2000 : 0 ))
  executed=$(cast keccak "MessageExecuted(bytes32,bytes32)")
  lastlog=$(l1 logs --from-block "$from" --to-block "$head" --address "$TELEPORTER" "$executed" --json | jq -c '.[-1] // empty')
  if [ -n "$lastlog" ]; then
    lb=$(cast to-dec "$(jq -r .blockNumber <<<"$lastlog")")
    ts=$(l1 block "$lb" --field timestamp)
    ok "last delivery on the L1: block $lb, $(date -u -r "$ts" '+%Y-%m-%d %H:%M:%S UTC'), tx $(jq -r .transactionHash <<<"$lastlog")"
  else
    warn "no delivery on the L1 in the last 2,000 blocks"
  fi
else
  warn "could not read the L1 head for the last delivery"
fi

echo "== 2. Relayer balance on the L1"
if bal=$(l1 balance "$RELAYER_ADDRESS") && fee=$(l1 base-fee); then
  per=$((DELIVERY_GAS * fee))
  left=$(awk -v b="$bal" -v p="$per" 'BEGIN { printf "%d", b / p }')
  msg="$(fmt "$(awk -v b="$bal" 'BEGIN{print b/1e18}')" 6) native, base fee $fee wei: about $left deliveries left"
  if [ "$left" -ge 100 ]; then ok "$msg"; elif [ "$left" -ge 10 ]; then warn "$msg"; else fail "$msg"; fi
else
  fail "could not read the relayer balance on the L1 (RPC down or rate-limited)"
fi

echo "== 3. Platform key on Fuji (pays UlakGateway.pay gas)"
if pbal=$(cast balance "$PLATFORM_ADDRESS" --ether --rpc-url "$FUJI" 2>/dev/null); then
  msg="$(fmt "$pbal" 6) AVAX"
  if awk -v b="$pbal" 'BEGIN { exit !(b >= 0.01) }'; then ok "$msg"; else warn "$msg (top up from the Fuji faucet)"; fi
else
  fail "could not read the platform balance on Fuji"
fi

echo "== 4. L1 validator on the P-Chain"
rpc() { curl -s -m 15 -X POST -H 'content-type:application/json' -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"$1\",\"params\":$2}" "$P_CHAIN"; }
vals=$(rpc platform.getCurrentValidators "{\"subnetID\":\"$L1_SUBNET\"}")
price=$(rpc platform.getValidatorFeeState '{}' | jq -r '.result.price // empty')
n=$(jq -r '.result.validators | length' <<<"$vals" 2>/dev/null)
if [ -n "$price" ] && [ "${n:-0}" -gt 0 ]; then
  while read -r node vbal; do
    secs=$((vbal / price))
    until_date=$(date -u -r $(( $(date +%s) + secs )) '+%Y-%m-%d %H:%M UTC')
    msg="$node: $(fmt "$(awk -v b="$vbal" 'BEGIN{print b/1e9}')" 4) AVAX, fee $price nAVAX/s -> runs out about $until_date ($(fmt "$(awk -v s="$secs" 'BEGIN{print s/86400}')" 1) days)"
    if [ "$secs" -ge $((3 * 86400)) ]; then ok "$msg"; elif [ "$secs" -ge 86400 ]; then warn "$msg: top up in Builder Console"; else fail "$msg: top up NOW in Builder Console"; fi
  done < <(jq -r '.result.validators[] | "\(.nodeID) \(.balance)"' <<<"$vals")
else
  fail "could not read the L1 validators or the fee from the P-Chain"
fi

echo "== 5. Payments delivered"
paid=$(cast call "$ULAK_GATEWAY" "totalPaidUsdc6()(uint256)" --rpc-url "$FUJI" 2>/dev/null | awk '{print $1}')
minted=$(l1 call "$ULAK_MINTER" "totalMintedUsdc6()(uint256)" | awk '{print $1}')
if [ -n "$paid" ] && [ -n "$minted" ]; then
  if [ "$paid" = "$minted" ]; then ok "paid on C-Chain = minted on the L1 = $(fmt "$(awk -v a="$paid" 'BEGIN{print a/1e6}')" 2) USDC (nothing in flight)"
  else warn "paid on C-Chain $paid usdc6, minted on the L1 $minted usdc6: $((paid - minted)) usdc6 in flight (normal for a few seconds after a payment)"; fi
else
  fail "could not read UlakGateway.totalPaidUsdc6 / UlakMinter.totalMintedUsdc6"
fi
topic=$(cast keccak "PaymentSent(uint256,address,address,uint256,bytes32,bytes32)")
# toBlock = current Fuji block: Routescan caches the answer for an identical URL ("latest").
fhead=$(cast block-number --rpc-url "$FUJI" 2>/dev/null || echo 99999999)
logs=$(curl -s -m 20 "$ROUTESCAN?module=logs&action=getLogs&address=$ULAK_GATEWAY&topic0=$topic&fromBlock=0&toBlock=$fhead")
if [ "$(jq -r '.status // empty' <<<"$logs" 2>/dev/null)" = "1" ]; then
  total=0; missing=0
  while read -r tx data; do
    total=$((total + 1))
    id=0x${data:130:64}
    r=$(l1 call "$TELEPORTER" "messageReceived(bytes32)(bool)" "$id") || r=""
    if [ -z "$r" ]; then
      missing=$((missing + 1))
      fail "could not read the L1 for Fuji tx $tx (rate limit?); run preflight again in a minute"
    elif [ "$r" != "true" ]; then
      missing=$((missing + 1))
      fail "not delivered: Fuji tx $tx (message $id) -> relayer/deliver.sh $tx"
    fi
    sleep 1
  done < <(jq -r '.result[] | "\(.transactionHash) \(.data)"' <<<"$logs")
  [ "$missing" -eq 0 ] && ok "all $total UlakGateway payments delivered on the L1 (Routescan list, may lag a few seconds)"
else
  warn "Routescan log API unavailable; rely on the paid = minted line above"
fi

echo
if [ "$fails" -gt 0 ]; then echo "$fails failed, $warns warnings"; exit 1; fi
echo "All checks passed ($warns warnings)."
