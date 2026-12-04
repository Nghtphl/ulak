#!/usr/bin/env bash
# Deploys Ulak's own contracts and wires their roles. Same conventions as script/ictt/ictt.sh.
#
#   script/deploy/deploy.sh <step>               dry run (default): nothing is signed or sent
#   script/deploy/deploy.sh <step> --broadcast   sends the transaction (only with the human's OK)
#
# Steps, in order (write each new address to ../.env before the next step):
#   kyc       L1    owner     deploy KycGate(owner)                                   -> KYC_GATE
#   book      L1    owner     deploy InvoiceBook(owner, KYC_GATE, Native, NATIVE_TOKEN_REMOTE,
#                             FUJI_C_ID, TOKEN_HOME, 0x0, REFUND_REQUIRED_GAS)       -> INVOICE_BOOK
#   router    Fuji  deployer  deploy PayRouter(owner, FUJI_USDC, TOKEN_HOME, L1_ID, NATIVE_TOKEN_REMOTE,
#                             INVOICE_BOOK, TREASURY_ADDRESS, REQUIRED_GAS, RECIPIENT_GAS) -> PAY_ROUTER
#   set-router L1   owner     InvoiceBook.setPayRouter(PAY_ROUTER)        (one time only)
#   operator  L1    owner     InvoiceBook.setOperator(OPERATOR_ADDRESS, true)   (BRIDGE_MODE=ictt only)
#   kyc-batch L1    owner     KycGate.setVerifiedBatch(KYC_VERIFIED, true)  (comma-separated list)
#   verify    Fuji  -         verify PayRouter source on Routescan (testnet.snowtrace.io)
#   status          -         read-only checks of everything above
#
# BRIDGE_MODE (in .env, default ictt):
#   ictt    two-way relaying. The operator role is granted, so queued refunds can be bridged back.
#   oneway  only Fuji -> L1 is relayed (our relayer today). The contracts are the same, but no
#           operator is set: InvoiceBook.refund would burn the coin on the L1 and send a message
#           nobody delivers to C-Chain, so refunds must stay queued until L1 -> C works. Switch
#           to ictt later and run `operator`.
#
# L1 contracts cannot be source-verified today: the L1 has no explorer with a verifier (the
# Builder Hub verifier only accepts chains in its l1-chains.json catalog; 362699 is not there).
#
# Keys come from ../.env and are never printed.
set -euo pipefail
cd "$(dirname "$0")/../.."
set -a; . ../.env; set +a

STEP="${1:-}"
BROADCAST=0
[[ "${2:-}" == "--broadcast" ]] && BROADCAST=1

L1_OWNER_ADDRESS="${L1_OWNER_ADDRESS:-$DEPLOYER_ADDRESS}"
L1_OWNER_PRIVATE_KEY="${L1_OWNER_PRIVATE_KEY:-$PRIVATE_KEY}"
BRIDGE_MODE="${BRIDGE_MODE:-ictt}"
OPERATOR_ADDRESS="${OPERATOR_ADDRESS:-$L1_OWNER_ADDRESS}"
REFUND_REQUIRED_GAS="${REFUND_REQUIRED_GAS:-250000}"
# Measured in RemoteDeliveryGas.t.sol / ReceiveTokensGas.t.sol (README section 11).
REQUIRED_GAS="${REQUIRED_GAS:-310000}"
RECIPIENT_GAS="${RECIPIENT_GAS:-162000}"
# Same API base as scripts/check-submission.mjs uses to read verification status.
ROUTESCAN_FUJI_API="https://api.routescan.io/v2/network/testnet/evm/43113/etherscan/api"
PLACEHOLDER=0x000000000000000000000000000000000000dEaD

case "$BRIDGE_MODE" in ictt | oneway) ;; *) echo "BRIDGE_MODE must be ictt or oneway" >&2; exit 1 ;; esac

need() { for v in "$@"; do [[ -n "${!v:-}" ]] || { echo "missing $v in .env" >&2; exit 1; }; done; }
chain_check() { # rpc expected_chain_id
  local got; got=$(cast chain-id --rpc-url "$1")
  [[ "$got" == "$2" ]] || { echo "RPC chain id $got != expected $2" >&2; exit 1; }
}
# In a dry run, addresses from earlier steps may not exist yet: use a placeholder and say so.
addr_or_placeholder() { # varname
  local v=$1
  if [[ -n "${!v:-}" ]]; then echo "${!v}"; elif ((BROADCAST)); then
    echo "missing $v in .env" >&2; exit 1
  else echo "dry run: $v not set, using $PLACEHOLDER" >&2; echo "$PLACEHOLDER"; fi
}
has_code() { [[ $(cast code "$1" --rpc-url "$2") != 0x ]]; }

deploy() { # <rpc> <from> <keyvar> <path:Contract> <constructor args...>
  local rpc=$1 from=$2 keyvar=$3 contract=$4; shift 4
  if ((BROADCAST)); then
    forge create "$contract" --rpc-url "$rpc" --private-key "${!keyvar}" --broadcast \
      --constructor-args "$@"
  else
    forge create "$contract" --rpc-url "$rpc" --from "$from" --unlocked --constructor-args "$@" \
      | grep -E '^(Contract|Warning)|"gas"'
    echo "dry run OK (the node accepted eth_estimateGas for the deployment)"
  fi
}

tx() { # <rpc> <from> <keyvar> <to> <sig> <args...>
  local rpc=$1 from=$2 keyvar=$3; shift 3
  if ((BROADCAST)); then
    cast send --rpc-url "$rpc" --private-key "${!keyvar}" "$@"
  else
    echo "dry run OK, eth_estimateGas = $(cast estimate --rpc-url "$rpc" --from "$from" "$@")"
  fi
}

case "$STEP" in
kyc)
  need L1_RPC_URL L1_CHAIN_ID
  chain_check "$L1_RPC_URL" "$L1_CHAIN_ID"
  deploy "$L1_RPC_URL" "$L1_OWNER_ADDRESS" L1_OWNER_PRIVATE_KEY src/KycGate.sol:KycGate \
    "$L1_OWNER_ADDRESS"
  ;;
book)
  need L1_RPC_URL L1_CHAIN_ID FUJI_C_BLOCKCHAIN_ID_HEX
  chain_check "$L1_RPC_URL" "$L1_CHAIN_ID"
  kyc=$(addr_or_placeholder KYC_GATE)
  remote=$(addr_or_placeholder NATIVE_TOKEN_REMOTE)
  home=$(addr_or_placeholder TOKEN_HOME)
  deploy "$L1_RPC_URL" "$L1_OWNER_ADDRESS" L1_OWNER_PRIVATE_KEY src/InvoiceBook.sol:InvoiceBook \
    "$L1_OWNER_ADDRESS" "$kyc" 0 "$remote" "$FUJI_C_BLOCKCHAIN_ID_HEX" "$home" \
    0x0000000000000000000000000000000000000000 "$REFUND_REQUIRED_GAS"
  ;;
router)
  need FUJI_RPC_URL DEPLOYER_ADDRESS FUJI_USDC L1_BLOCKCHAIN_ID_HEX TREASURY_ADDRESS
  chain_check "$FUJI_RPC_URL" 43113
  home=$(addr_or_placeholder TOKEN_HOME)
  remote=$(addr_or_placeholder NATIVE_TOKEN_REMOTE)
  book=$(addr_or_placeholder INVOICE_BOOK)
  # TREASURY_L1 is the ICTT fallback recipient: it must accept native coin (an EOA).
  [[ $(cast code "$TREASURY_ADDRESS" --rpc-url "$L1_RPC_URL") == 0x ]] \
    || { echo "TREASURY_ADDRESS has code on the L1; it must be an EOA" >&2; exit 1; }
  deploy "$FUJI_RPC_URL" "$DEPLOYER_ADDRESS" PRIVATE_KEY src/PayRouter.sol:PayRouter \
    "$DEPLOYER_ADDRESS" "$FUJI_USDC" "$home" "$L1_BLOCKCHAIN_ID_HEX" "$remote" "$book" \
    "$TREASURY_ADDRESS" "$REQUIRED_GAS" "$RECIPIENT_GAS"
  ;;
set-router)
  need L1_RPC_URL INVOICE_BOOK PAY_ROUTER
  current=$(cast call "$INVOICE_BOOK" "payRouter()(address)" --rpc-url "$L1_RPC_URL")
  [[ "$current" == 0x0000000000000000000000000000000000000000 ]] \
    || { echo "payRouter already set to $current (it can be set once)" >&2; exit 1; }
  has_code "$PAY_ROUTER" "$FUJI_RPC_URL" || { echo "no PayRouter code at $PAY_ROUTER on Fuji" >&2; exit 1; }
  tx "$L1_RPC_URL" "$L1_OWNER_ADDRESS" L1_OWNER_PRIVATE_KEY "$INVOICE_BOOK" \
    "setPayRouter(address)" "$PAY_ROUTER"
  ;;
operator)
  need L1_RPC_URL INVOICE_BOOK
  if [[ "$BRIDGE_MODE" != ictt ]]; then
    echo "BRIDGE_MODE=$BRIDGE_MODE: no operator, refunds stay queued (see the header)."; exit 0
  fi
  [[ $(cast call 0x0200000000000000000000000000000000000002 "readAllowList(address)(uint256)" \
    "$OPERATOR_ADDRESS" --rpc-url "$L1_RPC_URL") != 0 ]] \
    || { echo "OPERATOR_ADDRESS is not on the L1 txAllowList (ops/access.sh grant)" >&2; exit 1; }
  tx "$L1_RPC_URL" "$L1_OWNER_ADDRESS" L1_OWNER_PRIVATE_KEY "$INVOICE_BOOK" \
    "setOperator(address,bool)" "$OPERATOR_ADDRESS" true
  ;;
kyc-batch)
  need L1_RPC_URL KYC_GATE KYC_VERIFIED
  tx "$L1_RPC_URL" "$L1_OWNER_ADDRESS" L1_OWNER_PRIVATE_KEY "$KYC_GATE" \
    "setVerifiedBatch(address[],bool)" "[$KYC_VERIFIED]" true
  ;;
verify)
  need PAY_ROUTER ROUTESCAN_API_KEY FUJI_USDC TOKEN_HOME L1_BLOCKCHAIN_ID_HEX NATIVE_TOKEN_REMOTE \
    INVOICE_BOOK TREASURY_ADDRESS DEPLOYER_ADDRESS
  args=$(cast abi-encode \
    "c(address,address,address,bytes32,address,address,address,uint256,uint256)" \
    "$DEPLOYER_ADDRESS" "$FUJI_USDC" "$TOKEN_HOME" "$L1_BLOCKCHAIN_ID_HEX" \
    "$NATIVE_TOKEN_REMOTE" "$INVOICE_BOOK" "$TREASURY_ADDRESS" "$REQUIRED_GAS" "$RECIPIENT_GAS")
  cmd=(forge verify-contract "$PAY_ROUTER" src/PayRouter.sol:PayRouter --chain-id 43113
    --verifier etherscan --verifier-url "$ROUTESCAN_FUJI_API" --etherscan-api-key "$ROUTESCAN_API_KEY"
    --constructor-args "$args" --watch)
  if ((BROADCAST)); then "${cmd[@]}"; else echo "dry run, would run: ${cmd[*]/$ROUTESCAN_API_KEY/***}"; fi
  ;;
status)
  echo "BRIDGE_MODE=$BRIDGE_MODE"
  for v in KYC_GATE INVOICE_BOOK; do
    a="${!v:-}"; [[ -z "$a" ]] && { echo "$v: not set"; continue; }
    has_code "$a" "$L1_RPC_URL" && echo "$v $a: code on L1" || echo "$v $a: NO code on L1"
  done
  if [[ -n "${PAY_ROUTER:-}" ]]; then
    has_code "$PAY_ROUTER" "$FUJI_RPC_URL" && echo "PAY_ROUTER $PAY_ROUTER: code on Fuji" \
      || echo "PAY_ROUTER $PAY_ROUTER: NO code on Fuji"
  else echo "PAY_ROUTER: not set"; fi
  if [[ -n "${INVOICE_BOOK:-}" ]] && has_code "$INVOICE_BOOK" "$L1_RPC_URL"; then
    echo "book.payRouter = $(cast call "$INVOICE_BOOK" "payRouter()(address)" --rpc-url "$L1_RPC_URL")"
    echo "book.isOperator($OPERATOR_ADDRESS) = $(cast call "$INVOICE_BOOK" "isOperator(address)(bool)" "$OPERATOR_ADDRESS" --rpc-url "$L1_RPC_URL")"
  fi
  ;;
*)
  sed -n '2,30p' "$0"; exit 1 ;;
esac
