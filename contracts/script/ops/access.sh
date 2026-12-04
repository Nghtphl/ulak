#!/usr/bin/env bash
# One command to let an address use Ulak on the L1, or to take that away:
#   grant   KycGate.setVerified(addr, true)  + txAllowList.setEnabled(addr)
#   revoke  KycGate.setVerified(addr, false) + txAllowList.setNone(addr)
#   show    read both
#
#   script/ops/access.sh <grant|revoke|show> <address>               dry run (default)
#   script/ops/access.sh <grant|revoke|show> <address> --broadcast   send (only with the human's OK)
#
# Sellers need both (they send createInvoice / withdraw on the L1). Buyers only need KYC: they
# never send L1 transactions.
#
# Safety: the txAllowList setters overwrite the role. setEnabled on an Admin or Manager would
# demote it, and setNone would lock it out, so addresses that hold Admin (2) or Manager (3) are
# never touched here; only None (0) <-> Enabled (1) changes.
#
# Signs with L1_OWNER_PRIVATE_KEY (defaults to PRIVATE_KEY), the KycGate owner and txAllowList
# admin. Keys are never printed.
set -euo pipefail
cd "$(dirname "$0")/../.."
set -a; . ../.env; set +a

ACTION="${1:-}"; ADDR="${2:-}"
BROADCAST=0
[[ "${3:-}" == "--broadcast" ]] && BROADCAST=1
L1_OWNER_ADDRESS="${L1_OWNER_ADDRESS:-$DEPLOYER_ADDRESS}"
L1_OWNER_PRIVATE_KEY="${L1_OWNER_PRIVATE_KEY:-$PRIVATE_KEY}"
TX_ALLOW_LIST=0x0200000000000000000000000000000000000002

[[ "$ACTION" =~ ^(grant|revoke|show)$ && "$ADDR" =~ ^0x[0-9a-fA-F]{40}$ ]] \
  || { sed -n '2,10p' "$0"; exit 1; }
for v in L1_RPC_URL L1_CHAIN_ID KYC_GATE; do
  [[ -n "${!v:-}" ]] || { echo "missing $v in .env" >&2; exit 1; }
done
[[ $(cast chain-id --rpc-url "$L1_RPC_URL") == "$L1_CHAIN_ID" ]] || { echo "wrong L1 RPC" >&2; exit 1; }

role=$(cast call "$TX_ALLOW_LIST" "readAllowList(address)(uint256)" "$ADDR" --rpc-url "$L1_RPC_URL")
kyc=$(cast call "$KYC_GATE" "isVerified(address)(bool)" "$ADDR" --rpc-url "$L1_RPC_URL")
names=(None Enabled Admin Manager)
echo "$ADDR: txAllowList=${names[$role]:-$role} kyc=$kyc"
[[ "$ACTION" == show ]] && exit 0

tx() { # <to> <sig> <args...>
  if ((BROADCAST)); then
    cast send --rpc-url "$L1_RPC_URL" --private-key "$L1_OWNER_PRIVATE_KEY" "$@" --json \
      | jq -r '"  tx " + .transactionHash + " status " + .status'
  else
    echo "  dry run OK, eth_estimateGas = $(cast estimate --rpc-url "$L1_RPC_URL" --from "$L1_OWNER_ADDRESS" "$@")"
  fi
}

if [[ "$ACTION" == grant ]]; then
  [[ "$kyc" == true ]] && echo "KYC: already verified" \
    || { echo "KYC: setVerified(true)"; tx "$KYC_GATE" "setVerified(address,bool)" "$ADDR" true; }
  case "$role" in
    0) echo "txAllowList: setEnabled"; tx "$TX_ALLOW_LIST" "setEnabled(address)" "$ADDR" ;;
    *) echo "txAllowList: already ${names[$role]}, left as is" ;;
  esac
else
  [[ "$kyc" == false ]] && echo "KYC: already not verified" \
    || { echo "KYC: setVerified(false)"; tx "$KYC_GATE" "setVerified(address,bool)" "$ADDR" false; }
  case "$role" in
    1) echo "txAllowList: setNone"; tx "$TX_ALLOW_LIST" "setNone(address)" "$ADDR" ;;
    0) echo "txAllowList: already None" ;;
    *) echo "txAllowList: ${names[$role]} is never removed by this script; do it by hand if meant" ;;
  esac
fi
