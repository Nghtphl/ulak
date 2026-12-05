#!/usr/bin/env bash
# Keeps the one-way bridge delivering during a demo. Runs in the foreground; stop with Ctrl-C.
#
#   caffeinate -s relayer/watchdog.sh       # -s: the Mac does not sleep while on AC power
#
# Every WATCHDOG_INTERVAL seconds (default 60):
# 1. Relayer: only a container that is stopped (exited/created) is started again (docker start), and
#    a missing one is created with relayer/run.sh. A running container is never touched: /health
#    answers 503 by design (the L1 validator is unreachable over P2P), so it is not a restart reason.
#    "restarting" is left to Docker's restart policy. Starts are at least WATCHDOG_BACKOFF seconds
#    apart (default 300), doubling after each start up to 1800, back to the default once the relayer
#    has run for 10 minutes: a relayer that dies at start (e.g. HTTP 429 from the L1 node while it
#    reads its config) is not restarted into a 429 loop (2026-12-05 11:31-11:45 UTC).
# 2. Payments: lists every UlakGateway PaymentSent from Routescan's public log API (the public
#    Fuji RPC cannot scan history), and for each payment not yet known as delivered and older than
#    WATCHDOG_GRACE seconds (default 45; the relayer itself needs 2-4 s), asks the L1
#    TeleporterMessenger messageReceived(id). Not received -> relayer/deliver.sh <fuji tx>.
#    Delivered message IDs are remembered in relayer/.watchdog-delivered, so each is read once.
# L1 reads go through relayer/l1.sh: one call every 10 s at most, waits on HTTP 429.
# Every action goes to relayer/watchdog.log (and the terminal).
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")" || exit 1
set -a; . ../.env; set +a
. ./l1.sh

INTERVAL=${WATCHDOG_INTERVAL:-60}
GRACE=${WATCHDOG_GRACE:-45}
LOG=${WATCHDOG_LOG:-$PWD/watchdog.log}
DONE_FILE=$PWD/.watchdog-delivered
CONTAINER=ulak-icm-relayer
API=http://127.0.0.1:8080
TELEPORTER=0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf
FUJI=${FUJI_RPC_URL:-https://api.avax-test.network/ext/bc/C/rpc}
ROUTESCAN=https://api.routescan.io/v2/network/testnet/evm/43113/etherscan/api
TOPIC=$(cast keccak "PaymentSent(uint256,address,address,uint256,bytes32,bytes32)")
: "${ULAK_GATEWAY:?ULAK_GATEWAY is not set in .env}" "${L1_RPC_URL:?L1_RPC_URL is not set in .env}"
touch "$DONE_FILE"

BACKOFF_MIN=${WATCHDOG_BACKOFF:-300}
BACKOFF_MAX=1800
BACKOFF=$BACKOFF_MIN
LAST_START=0
now_s() { echo "${WATCHDOG_NOW:-$(date +%s)}"; } # WATCHDOG_NOW: tests only

log() { printf '%s %s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" "$*" | tee -a "$LOG"; }
L1_LOG=log
trap 'log "watchdog stopped"; exit 0' INT TERM

ensure_relayer() {
  local state code started up wait
  # docker inspect prints an empty line and fails when the container does not exist.
  state=$(docker inspect -f '{{.State.Status}}' "$CONTAINER" 2>/dev/null) || state=missing
  if [ "$state" = "running" ]; then
    # Healthy for 10 minutes: the next start (if ever needed) waits the minimum again.
    started=$(docker inspect -f '{{.State.StartedAt}}' "$CONTAINER" 2>/dev/null | cut -c1-19)
    up=$(( $(now_s) - $(date -u -j -f '%Y-%m-%dT%H:%M:%S' "$started" +%s 2>/dev/null || echo "$(now_s)") ))
    [ "$up" -ge 600 ] && BACKOFF=$BACKOFF_MIN
    return 0
  fi
  if [ "$state" = "restarting" ]; then
    log "relayer container is restarting (Docker's restart policy handles it); not starting it"
    return 1
  fi
  wait=$(( LAST_START + BACKOFF - $(now_s) ))
  if [ "$LAST_START" -gt 0 ] && [ "$wait" -gt 0 ]; then
    log "relayer container is $state; next start allowed in ${wait}s (backoff ${BACKOFF}s)"
    return 1
  fi
  if [ "$LAST_START" -gt 0 ]; then BACKOFF=$(( BACKOFF * 2 > BACKOFF_MAX ? BACKOFF_MAX : BACKOFF * 2 )); fi
  LAST_START=$(now_s)
  if [ "$state" = "missing" ]; then
    log "relayer container is gone: starting it (relayer/run.sh)"
    ./run.sh start >>"$LOG" 2>&1 || { log "relayer/run.sh failed (see above)"; return 1; }
  else
    log "relayer container is $state: docker start"
    docker start "$CONTAINER" >>"$LOG" 2>&1 || { log "docker start failed"; return 1; }
  fi
  for _ in $(seq 1 30); do
    code=$(curl -s -o /dev/null -m 3 -w '%{http_code}' "$API/health" || true)
    if [ "$code" = "200" ] || [ "$code" = "503" ]; then log "relayer is up (API answers HTTP $code)"; return 0; fi
    sleep "${WATCHDOG_POLL:-2}"
  done
  log "relayer started but its API does not answer after 60 s"
  return 1
}

check_payments() {
  local list now tx data ts id age r rc head listed paid
  # toBlock is the current Fuji block, not "latest": Routescan serves a cached answer for the
  # same URL (seen on 2026-12-04: a 12-minute-old list without the newest payment).
  head=$(cast block-number --rpc-url "$FUJI" 2>/dev/null) || { log "cannot read the Fuji head; trying again next round"; return 1; }
  list=$(curl -s -m 20 "$ROUTESCAN?module=logs&action=getLogs&address=$ULAK_GATEWAY&topic0=$TOPIC&fromBlock=0&toBlock=$head")
  if [ "$(jq -r '.status // empty' <<<"$list" 2>/dev/null)" != "1" ]; then
    log "Routescan log API unavailable ($(head -c 120 <<<"$list")); trying again next round"
    return 1
  fi
  # Guard: the listed payments must add up to what the gateway holds for payments (Fuji read).
  listed=$(jq -r '[.result[].data[2:66]] | map("0x" + .) | join(" ")' <<<"$list" | { t=0; for v in $(cat); do t=$((t + v)); done; echo $t; })
  paid=$(cast call "$ULAK_GATEWAY" "totalPaidUsdc6()(uint256)" --rpc-url "$FUJI" 2>/dev/null | awk '{print $1}')
  if [ -n "$paid" ] && [ "$listed" -lt "$paid" ]; then
    log "Routescan lists $listed usdc6 of payments, the gateway holds $paid: its index is behind; checking what it lists"
  fi
  now=$(date +%s)
  while read -r tx data ts; do
    id=0x${data:130:64}
    grep -qx "$id" "$DONE_FILE" && continue
    age=$((now - ts))
    [ "$age" -lt "$GRACE" ] && continue # the relayer normally delivers within seconds
    if ! r=$(l1 call "$TELEPORTER" "messageReceived(bytes32)(bool)" "$id"); then
      log "cannot read the L1 ($L1_LAST_ERROR); trying again next round"
      return 1
    fi
    if [ "$r" = "true" ]; then
      echo "$id" >>"$DONE_FILE"
      log "delivered: Fuji tx $tx (message $id)"
      continue
    fi
    log "NOT DELIVERED after ${age}s: Fuji tx $tx (message $id): running relayer/deliver.sh"
    ./deliver.sh "$tx" </dev/null 2>&1 | sed -l -E 's#https?://[^ ]+#<rpc>#g' | while IFS= read -r line; do log "  deliver.sh: $line"; done
    rc=${PIPESTATUS[0]}
    if [ "$rc" -eq 0 ]; then
      echo "$id" >>"$DONE_FILE"
      log "recovered: Fuji tx $tx delivered"
    else
      log "deliver.sh exited $rc for Fuji tx $tx; trying again next round"
    fi
  done < <(jq -r '.result[] | "\(.transactionHash) \(.data) \(.timeStamp)"' <<<"$list" |
    while read -r a b c; do echo "$a $b $((c))"; done)
}

[ "${WATCHDOG_SOURCE_ONLY:-}" = 1 ] && return 0 # tests source the functions only
log "watchdog started: every ${INTERVAL}s, grace ${GRACE}s, L1 at most one call per ${L1_MIN_GAP}s, log $LOG"
while true; do
  ensure_relayer && check_payments
  sleep "$INTERVAL" & wait $! # wait returns at once on Ctrl-C/TERM, so the trap runs
done
