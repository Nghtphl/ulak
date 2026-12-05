#!/usr/bin/env bash
# Delivers one Fuji -> Ulak L1 payment by hand, through our own relayer's /relay API.
# Use it for a UlakGateway.pay that was sent while the relayer was down: the relayer starts
# from the chain head (process-missed-blocks: false), so it never picks such a message up.
#
#   relayer/deliver.sh <fuji pay tx hash>
#
# Steps: read the Fuji receipt -> Teleporter message ID (SendCrossChainMessage topic 1) and
# Warp message ID (Warp precompile log topic 2) -> skip if the L1 already received it ->
# POST /relay {blockchain-id, message-id (the WARP ID), block-num} -> wait until the L1
# TeleporterMessenger has it -> report whether UlakMinter executed it.
# The relayer must be running (relayer/run.sh); its API listens on 127.0.0.1:8080.
# Source: icm-relayer v1.8.4 relayer/api/relay_message.go (relayAPIHandler) and
# relayer/message_coordinator.go (ProcessMessageID -> FetchWarpMessage).
set -euo pipefail
cd "$(dirname "$0")"
# Per-run overrides win over .env (RELAYER_API=... L1_RPC_URL=... relayer/deliver.sh), so a test run
# against a fake endpoint cannot end up at the live relayer (son_rotus SF-12).
_o_api=${RELAYER_API-}; _o_l1=${L1_RPC_URL-}; _o_fuji=${FUJI_RPC_URL-}
set -a; . ../.env; set +a
[ -z "$_o_api" ] || RELAYER_API=$_o_api
[ -z "$_o_l1" ] || L1_RPC_URL=$_o_l1
[ -z "$_o_fuji" ] || FUJI_RPC_URL=$_o_fuji
. ./l1.sh # l1: throttled L1 reads (one per 10 s at most), waits on HTTP 429

TX=${1:?usage: relayer/deliver.sh <fuji pay tx hash>}
FUJI=${FUJI_RPC_URL:-https://api.avax-test.network/ext/bc/C/rpc}
L1=${L1_RPC_URL:?L1_RPC_URL is not set in .env}
API=${RELAYER_API:-http://127.0.0.1:8080}
FUJI_C_ID=yH8D7ThNJkxmtkuv2jgBa4P1Rn3Qpr4pPr7QYNfcdoS6k6HWp
TELEPORTER=0x253b2784c75e510dd0ff1da844684a1ac0aa5fcf
WARP=0x0200000000000000000000000000000000000005
EXECUTED_TOPIC=$(cast keccak "MessageExecuted(bytes32,bytes32)")

# --async: an unknown hash fails at once instead of polling Fuji forever (SF-3).
receipt=$(cast receipt "$TX" --async --json --rpc-url "$FUJI") || { echo "Fuji tx $TX not found" >&2; exit 1; }
[ "$(jq -r .status <<<"$receipt")" = "0x1" ] || { echo "Fuji tx $TX failed or is unknown" >&2; exit 1; }
block=$(cast to-dec "$(jq -r .blockNumber <<<"$receipt")")
teleporter_id=$(jq -r --arg a "$TELEPORTER" '[.logs[] | select((.address|ascii_downcase)==$a)][0].topics[1] // empty' <<<"$receipt")
warp_id=$(jq -r --arg a "$WARP" '[.logs[] | select((.address|ascii_downcase)==$a)][0].topics[2] // empty' <<<"$receipt")
[ -n "$teleporter_id" ] && [ -n "$warp_id" ] || { echo "No Teleporter message in $TX" >&2; exit 1; }
echo "Fuji block $block, Teleporter message $teleporter_id, Warp message $warp_id"

received() { l1 call "$TELEPORTER" "messageReceived(bytes32)(bool)" "$teleporter_id" || echo "unknown"; }
first=$(received)
if [ "$first" = "true" ]; then
  echo "Already delivered to the L1. Nothing to do."; exit 0
elif [ "$first" != "false" ]; then
  echo "Could not read the L1 ($L1_LAST_ERROR). Try again in a few minutes." >&2; exit 1
fi

code=$(curl -s -o /dev/null -w '%{http_code}' "$API/health" || true)
[ "$code" = "200" ] || [ "$code" = "503" ] || {
  echo "Relayer API not reachable at $API (HTTP $code). Start it: relayer/run.sh" >&2; exit 1; }

echo "Asking the relayer to deliver it..."
body=$(jq -nc --arg c "$FUJI_C_ID" --arg m "$warp_id" --argjson b "$block" \
  '{"blockchain-id":$c,"message-id":$m,"block-num":$b}')
for attempt in 1 2 3; do
  resp=$(curl -s -w '\n%{http_code}' -X POST -H 'Content-Type: application/json' -d "$body" "$API/relay")
  status=$(tail -n1 <<<"$resp"); out=$(sed '$d' <<<"$resp")
  [ "$status" = "200" ] && break
  # The relayer itself reads the L1 first; a 429 there is temporary.
  if docker logs --tail 3 ulak-icm-relayer 2>&1 | grep -q "429"; then
    echo "The L1 RPC rate-limited the relayer (429); waiting 60 s (attempt $attempt of 3)..." >&2
    sleep 60
  else
    break
  fi
done
if [ "$status" != "200" ]; then
  echo "Relayer answered HTTP $status: $out" >&2
  echo "Last relayer log lines:" >&2; docker logs --tail 15 ulak-icm-relayer 2>&1 | cut -c1-300 >&2
  exit 1
fi
date +%s >"$L1_STAMP" # the relayer just read and wrote the L1: start our 10 s gap from here
l1_tx=$(jq -r '."transaction-hash"' <<<"$out")
echo "L1 delivery tx $l1_tx"
if [[ "$l1_tx" =~ ^0x0+$ ]]; then
  # The message was delivered between our check and the request (another deliverer): the relayer
  # answers with a zero hash and there is no receipt to wait for (SF-4).
  echo "Someone else delivered it just now; checking the L1..."
  for _ in $(seq 1 3); do [ "$(received)" = "true" ] && { echo "Delivered to the L1. Execution was not checked (no tx hash)."; exit 0; }; done
  echo "The relayer reports no delivery tx and the L1 does not show the message yet. Run this again in a minute." >&2; exit 1
fi

ok=""
for _ in $(seq 1 9); do [ "$(received)" = "true" ] && { ok=1; break; }; done # 10 s apart
[ -n "$ok" ] || { echo "Not seen on the L1 after about 90 s; check $l1_tx" >&2; exit 1; }

l1_receipt=$(l1 receipt "$l1_tx" --json) || { echo "Could not read the L1 receipt of $l1_tx" >&2; exit 1; }
if jq -e --arg t "$EXECUTED_TOPIC" --arg id "$teleporter_id" \
  'any(.logs[]; .topics[0]==$t and .topics[1]==$id)' <<<"$l1_receipt" >/dev/null; then
  echo "Delivered and executed: UlakMinter minted the payment and InvoiceBook applied it."
else
  echo "Delivered, but execution FAILED: Teleporter stored it (nothing minted, no money lost)." >&2
  echo "Anyone can run it again with more gas: TeleporterMessenger.retryMessageExecution(" >&2
  echo "  0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5 (Fuji C-Chain)," >&2
  echo "  <TeleporterMessage from the MessageExecutionFailed event in $l1_tx>). See README §13." >&2
  exit 2
fi
