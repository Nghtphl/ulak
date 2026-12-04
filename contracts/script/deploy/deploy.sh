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
# One-way bridge (BRIDGE_MODE=oneway), the live path today. Order matters: the L1 contracts come
# first, the gateway takes their addresses as immutables, then the L1 one-time setters point back.
# No address is predicted across chains.
#   kyc            L1    owner     (same as above)                                         -> KYC_GATE
#   ow-book        L1    owner     InvoiceBook(owner, KYC_GATE, Rail.Minter=2, zeros)       -> INVOICE_BOOK
#   ow-minter      L1    owner     UlakMinter(owner, TELEPORTER_MESSENGER, FUJI_C_ID, INVOICE_BOOK)
#                                                                                           -> ULAK_MINTER
#   ow-set-minter  L1    owner     InvoiceBook.setMinter(ULAK_MINTER)            (one time only)
#   ow-mint-enable L1    owner     nativeMinter.setEnabled(ULAK_MINTER)   (only if its role is None)
#   ow-gateway     Fuji  deployer  UlakGateway(owner, FUJI_USDC, TELEPORTER_MESSENGER, L1_ID,
#                                  ULAK_MINTER, INVOICE_BOOK, ONEWAY_REQUIRED_GAS)          -> ULAK_GATEWAY
#   ow-set-gateway L1    owner     UlakMinter.setGateway(ULAK_GATEWAY)           (one time only)
#   kyc-batch      L1    owner     (same as above)
#   ow-collateral  Fuji  deployer  lock USDC for the L1 supply not yet backed (prints every term)
#   ow-relayer-config -  -         relayer/config.json: relay only messages whose origin sender is
#                                  ULAK_GATEWAY (allowed-origin-sender-addresses); local file only
#   ow-verify      Fuji  -         verify UlakGateway on Routescan
#   ow-l1-bytecode -     -         L1 contracts: compare on-chain code with a local anvil deployment
#   ow-demote-cmd  -     -         PRINT (never send) the command that removes the owner's
#                                  nativeMinter Admin role
#   ow-status      -     -         read-only checks of the one-way setup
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
# UlakGateway.MIN_REQUIRED_GAS: worst UlakMinter path 199,367 + 30%, rounded up (OneWayGas.t.sol).
ONEWAY_REQUIRED_GAS="${ONEWAY_REQUIRED_GAS:-260000}"
NATIVE_MINTER=0x0200000000000000000000000000000000000001
TX_ALLOW_LIST=0x0200000000000000000000000000000000000002
ZERO=0x0000000000000000000000000000000000000000
ZERO32=0x0000000000000000000000000000000000000000000000000000000000000000
# Same API base as scripts/check-submission.mjs uses to read verification status.
ROUTESCAN_FUJI_API="https://api.routescan.io/v2/network/testnet/evm/43113/etherscan/api"
# Routescan needs no API key: its Foundry guide passes the literal "verifyContract"
# (info.routescan.io/en/articles/11992459-deploying-and-verifying-contracts-foundry).
ROUTESCAN_API_KEY="${ROUTESCAN_API_KEY:-verifyContract}"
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

oneway_only() {
  [[ "$BRIDGE_MODE" == oneway ]] || { echo "set BRIDGE_MODE=oneway in .env for $STEP" >&2; exit 1; }
}
role_name() { local n=(None Enabled Admin Manager); echo "${n[$1]:-$1}"; }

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
ow-book)
  oneway_only; need L1_RPC_URL L1_CHAIN_ID
  chain_check "$L1_RPC_URL" "$L1_CHAIN_ID"
  kyc=$(addr_or_placeholder KYC_GATE)
  deploy "$L1_RPC_URL" "$L1_OWNER_ADDRESS" L1_OWNER_PRIVATE_KEY src/InvoiceBook.sol:InvoiceBook \
    "$L1_OWNER_ADDRESS" "$kyc" 2 "$ZERO" "$ZERO32" "$ZERO" "$ZERO" 0
  ;;
ow-minter)
  oneway_only; need L1_RPC_URL L1_CHAIN_ID TELEPORTER_MESSENGER FUJI_C_BLOCKCHAIN_ID_HEX
  chain_check "$L1_RPC_URL" "$L1_CHAIN_ID"
  has_code "$TELEPORTER_MESSENGER" "$L1_RPC_URL" || { echo "no TeleporterMessenger on the L1" >&2; exit 1; }
  book=$(addr_or_placeholder INVOICE_BOOK)
  deploy "$L1_RPC_URL" "$L1_OWNER_ADDRESS" L1_OWNER_PRIVATE_KEY src/UlakMinter.sol:UlakMinter \
    "$L1_OWNER_ADDRESS" "$TELEPORTER_MESSENGER" "$FUJI_C_BLOCKCHAIN_ID_HEX" "$book"
  ;;
ow-set-minter)
  oneway_only; need L1_RPC_URL INVOICE_BOOK ULAK_MINTER
  current=$(cast call "$INVOICE_BOOK" "minter()(address)" --rpc-url "$L1_RPC_URL")
  [[ "$current" == "$ZERO" ]] || { echo "minter already set to $current (one time only)" >&2; exit 1; }
  has_code "$ULAK_MINTER" "$L1_RPC_URL" || { echo "no UlakMinter code at $ULAK_MINTER" >&2; exit 1; }
  tx "$L1_RPC_URL" "$L1_OWNER_ADDRESS" L1_OWNER_PRIVATE_KEY "$INVOICE_BOOK" "setMinter(address)" "$ULAK_MINTER"
  ;;
ow-mint-enable)
  # setEnabled overwrites the role: on an Admin/Manager it would demote it. Same rule as
  # ops/access.sh: only None (0) -> Enabled (1), and never the owner itself.
  oneway_only; need L1_RPC_URL ULAK_MINTER
  lc() { tr '[:upper:]' '[:lower:]' <<<"$1"; } # bash 3.2 on macOS has no ${v,,}
  [[ $(lc "$ULAK_MINTER") != $(lc "$L1_OWNER_ADDRESS") ]] || { echo "ULAK_MINTER is the owner" >&2; exit 1; }
  has_code "$ULAK_MINTER" "$L1_RPC_URL" || { echo "no UlakMinter code at $ULAK_MINTER" >&2; exit 1; }
  role=$(cast call "$NATIVE_MINTER" "readAllowList(address)(uint256)" "$ULAK_MINTER" --rpc-url "$L1_RPC_URL")
  case "$role" in
    0) tx "$L1_RPC_URL" "$L1_OWNER_ADDRESS" L1_OWNER_PRIVATE_KEY "$NATIVE_MINTER" "setEnabled(address)" "$ULAK_MINTER" ;;
    1) echo "nativeMinter: ULAK_MINTER already Enabled" ;;
    *) echo "nativeMinter: ULAK_MINTER is $(role_name "$role"); not touched" >&2; exit 1 ;;
  esac
  ;;
ow-gateway)
  oneway_only; need FUJI_RPC_URL DEPLOYER_ADDRESS FUJI_USDC TELEPORTER_MESSENGER L1_BLOCKCHAIN_ID_HEX
  chain_check "$FUJI_RPC_URL" 43113
  has_code "$TELEPORTER_MESSENGER" "$FUJI_RPC_URL" || { echo "no TeleporterMessenger on Fuji" >&2; exit 1; }
  minter=$(addr_or_placeholder ULAK_MINTER)
  book=$(addr_or_placeholder INVOICE_BOOK)
  if ((BROADCAST)); then
    has_code "$minter" "$L1_RPC_URL" || { echo "no UlakMinter code at $minter on the L1" >&2; exit 1; }
    has_code "$book" "$L1_RPC_URL" || { echo "no InvoiceBook code at $book on the L1" >&2; exit 1; }
  fi
  deploy "$FUJI_RPC_URL" "$DEPLOYER_ADDRESS" PRIVATE_KEY src/UlakGateway.sol:UlakGateway \
    "$DEPLOYER_ADDRESS" "$FUJI_USDC" "$TELEPORTER_MESSENGER" "$L1_BLOCKCHAIN_ID_HEX" "$minter" "$book" \
    "$ONEWAY_REQUIRED_GAS"
  ;;
ow-set-gateway)
  oneway_only; need L1_RPC_URL FUJI_RPC_URL ULAK_MINTER ULAK_GATEWAY
  current=$(cast call "$ULAK_MINTER" "gateway()(address)" --rpc-url "$L1_RPC_URL")
  [[ "$current" == "$ZERO" ]] || { echo "gateway already set to $current (one time only)" >&2; exit 1; }
  has_code "$ULAK_GATEWAY" "$FUJI_RPC_URL" || { echo "no UlakGateway code at $ULAK_GATEWAY on Fuji" >&2; exit 1; }
  [[ $(cast call "$ULAK_GATEWAY" "ULAK_MINTER()(address)" --rpc-url "$FUJI_RPC_URL") == "$ULAK_MINTER" ]] \
    || { echo "UlakGateway.ULAK_MINTER is not ULAK_MINTER" >&2; exit 1; }
  tx "$L1_RPC_URL" "$L1_OWNER_ADDRESS" L1_OWNER_PRIVATE_KEY "$ULAK_MINTER" "setGateway(address)" "$ULAK_GATEWAY"
  ;;
ow-collateral)
  # Spendable L1 supply = genesis alloc + nativeMinter mints - balance(0x…dEaD) - balance(0x0100…0).
  # Each term is read, none assumed. Locked collateral must back what UlakMinter did not mint:
  #   need = ceil(supply / 1e12) - UlakGateway.collateralUsdc6 - UlakMinter.totalMintedUsdc6
  oneway_only; need L1_RPC_URL FUJI_RPC_URL L1_BLOCKCHAIN_ID FUJI_USDC DEPLOYER_ADDRESS
  genesis=$(curl -sf -X POST -H 'content-type:application/json' --data \
    "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"platform.getTx\",\"params\":{\"txID\":\"$L1_BLOCKCHAIN_ID\",\"encoding\":\"json\"}}" \
    https://api.avax-test.network/ext/bc/P | jq -r '.result.tx.unsignedTx.genesisData' | base64 -d \
    | python3 -c 'import json,sys; g=json.load(sys.stdin); print(sum(int(v.get("balance","0x0"),16) for v in g["alloc"].values()))')
  # Only NativeCoinMinted (address indexed sender, address indexed recipient, uint256 amount);
  # the precompile also emits RoleSet from the same address.
  minted_topic=$(cast keccak "NativeCoinMinted(address,address,uint256)")
  mints=$(cast logs --address "$NATIVE_MINTER" --from-block 0 --to-block latest --rpc-url "$L1_RPC_URL" --json \
    | python3 -c 'import json,sys; t=sys.argv[1]; print(sum(int(l["data"],16) for l in json.load(sys.stdin) if l["topics"][0]==t))' "$minted_topic")
  dead=$(cast balance 0x000000000000000000000000000000000000dEaD --rpc-url "$L1_RPC_URL")
  burn=$(cast balance 0x0100000000000000000000000000000000000000 --rpc-url "$L1_RPC_URL")
  locked=0; minted=0
  if [[ -n "${ULAK_GATEWAY:-}" ]] && has_code "$ULAK_GATEWAY" "$FUJI_RPC_URL"; then
    locked=$(cast call "$ULAK_GATEWAY" "collateralUsdc6()(uint256)" --rpc-url "$FUJI_RPC_URL" | cut -d' ' -f1)
  fi
  if [[ -n "${ULAK_MINTER:-}" ]] && has_code "$ULAK_MINTER" "$L1_RPC_URL"; then
    minted=$(cast call "$ULAK_MINTER" "totalMintedUsdc6()(uint256)" --rpc-url "$L1_RPC_URL" | cut -d' ' -f1)
  fi
  read -r supply target needed < <(python3 -c "
g,m,d,b,l,t=$genesis,$mints,$dead,$burn,$locked,$minted
s=g+m-d-b; tg=-(-s//10**12); print(s, tg, max(tg-l-t,0))")
  echo "genesis alloc (P-Chain CreateChainTx $L1_BLOCKCHAIN_ID) : $genesis wei"
  echo "nativeMinter mints (logs of $NATIVE_MINTER, block 0..latest) : $mints wei"
  echo "balance 0x…dEaD (L1)                                : $dead wei"
  echo "balance 0x0100…0 (L1, burnt fees)                   : $burn wei"
  echo "spendable supply                                    : $supply wei"
  echo "target = ceil(supply / 1e12)                        : $target usdc6 (rounded up: locked x 1e12 >= supply)"
  echo "already backed: collateral $locked + minted $minted usdc6"
  echo "to lock now                                         : $needed usdc6"
  ((needed > 0)) || { echo "nothing to lock"; exit 0; }
  bal=$(cast call "$FUJI_USDC" "balanceOf(address)(uint256)" "$DEPLOYER_ADDRESS" --rpc-url "$FUJI_RPC_URL" | cut -d' ' -f1)
  ((bal >= needed)) || { echo "deployer has $bal usdc6 on Fuji, needs $needed" >&2; exit 1; }
  gw=$(addr_or_placeholder ULAK_GATEWAY)
  tx "$FUJI_RPC_URL" "$DEPLOYER_ADDRESS" PRIVATE_KEY "$FUJI_USDC" "approve(address,uint256)" "$gw" "$needed"
  if ((BROADCAST)); then
    tx "$FUJI_RPC_URL" "$DEPLOYER_ADDRESS" PRIVATE_KEY "$gw" "lockCollateral(uint256)" "$needed"
  else
    echo "dry run: lockCollateral($needed) is estimated only after the approval exists"
  fi
  ;;
ow-relayer-config)
  oneway_only; need ULAK_GATEWAY
  cfg=../relayer/config.json
  [[ $(jq '.["source-blockchains"] | length' "$cfg") == 1 ]] || { echo "expected one source (Fuji)" >&2; exit 1; }
  new=$(jq --arg g "$ULAK_GATEWAY" '.["source-blockchains"][0]["allowed-origin-sender-addresses"] = [$g]' "$cfg")
  if ((BROADCAST)); then printf '%s\n' "$new" > "$cfg"; echo "wrote $cfg (restart the relayer)"; else
    echo "dry run, would set allowed-origin-sender-addresses = [$ULAK_GATEWAY] in $cfg"; fi
  ;;
ow-verify)
  oneway_only; need ULAK_GATEWAY ROUTESCAN_API_KEY FUJI_USDC TELEPORTER_MESSENGER L1_BLOCKCHAIN_ID_HEX \
    ULAK_MINTER INVOICE_BOOK DEPLOYER_ADDRESS
  args=$(cast abi-encode "c(address,address,address,bytes32,address,address,uint256)" \
    "$DEPLOYER_ADDRESS" "$FUJI_USDC" "$TELEPORTER_MESSENGER" "$L1_BLOCKCHAIN_ID_HEX" "$ULAK_MINTER" \
    "$INVOICE_BOOK" "$ONEWAY_REQUIRED_GAS")
  cmd=(forge verify-contract "$ULAK_GATEWAY" src/UlakGateway.sol:UlakGateway --chain-id 43113
    --verifier etherscan --verifier-url "$ROUTESCAN_FUJI_API" --etherscan-api-key "$ROUTESCAN_API_KEY"
    --constructor-args "$args" --watch)
  if ((BROADCAST)); then "${cmd[@]}"; else echo "dry run, would run: ${cmd[*]/$ROUTESCAN_API_KEY/***}"; fi
  ;;
ow-l1-bytecode)
  # The L1 has no source verifier. Instead: deploy the same contracts with the same constructor
  # arguments on a local anvil (unlocked default account, no key) and compare the runtime code.
  # All immutables are constructor arguments, so identical sources give identical code.
  oneway_only; need L1_RPC_URL KYC_GATE INVOICE_BOOK ULAK_MINTER TELEPORTER_MESSENGER FUJI_C_BLOCKCHAIN_ID_HEX
  port=8599; anvil --port "$port" --silent & apid=$!; trap 'kill $apid 2>/dev/null' EXIT; sleep 2
  local_rpc="http://127.0.0.1:$port"; from=$(cast rpc eth_accounts --rpc-url "$local_rpc" | jq -r '.[0]')
  cmp() { # name onchain path:Contract args...
    local name=$1 addr=$2 contract=$3; shift 3
    local a; a=$(forge create "$contract" --rpc-url "$local_rpc" --from "$from" --unlocked --broadcast \
      --constructor-args "$@" 2>/dev/null | awk '/Deployed to:/{print $3}')
    if [[ $(cast code "$addr" --rpc-url "$L1_RPC_URL") == $(cast code "$a" --rpc-url "$local_rpc") ]]; then
      echo "$name $addr: runtime code matches the source"
    else echo "$name $addr: MISMATCH"; fi
  }
  cmp KycGate "$KYC_GATE" src/KycGate.sol:KycGate "$L1_OWNER_ADDRESS"
  cmp InvoiceBook "$INVOICE_BOOK" src/InvoiceBook.sol:InvoiceBook \
    "$L1_OWNER_ADDRESS" "$KYC_GATE" 2 "$ZERO" "$ZERO32" "$ZERO" "$ZERO" 0
  cmp UlakMinter "$ULAK_MINTER" src/UlakMinter.sol:UlakMinter \
    "$L1_OWNER_ADDRESS" "$TELEPORTER_MESSENGER" "$FUJI_C_BLOCKCHAIN_ID_HEX" "$INVOICE_BOOK"
  ;;
ow-demote-cmd)
  # Printed only. Admin can change any role, its own included (avalanchego v1.15.0
  # graft/subnet-evm/precompile/allowlist/role.go, CanModify). The owner is the ONLY nativeMinter
  # admin (genesis), so this is permanent: nobody could disable or replace UlakMinter afterwards
  # without a network upgrade.
  echo "cast send $NATIVE_MINTER \"setNone(address)\" $L1_OWNER_ADDRESS --rpc-url \"\$L1_RPC_URL\" --private-key \"\$L1_OWNER_PRIVATE_KEY\""
  ;;
ow-status)
  echo "BRIDGE_MODE=$BRIDGE_MODE"
  for v in KYC_GATE INVOICE_BOOK ULAK_MINTER; do
    a="${!v:-}"; [[ -z "$a" ]] && { echo "$v: not set"; continue; }
    has_code "$a" "$L1_RPC_URL" && echo "$v $a: code on L1" || echo "$v $a: NO code on L1"
  done
  if [[ -n "${ULAK_GATEWAY:-}" ]]; then
    has_code "$ULAK_GATEWAY" "$FUJI_RPC_URL" && echo "ULAK_GATEWAY $ULAK_GATEWAY: code on Fuji" \
      || echo "ULAK_GATEWAY $ULAK_GATEWAY: NO code on Fuji"
    for f in totalPaidUsdc6 collateralUsdc6 totalLockedUsdc6 requiredGasLimit; do
      echo "gateway.$f = $(cast call "$ULAK_GATEWAY" "$f()(uint256)" --rpc-url "$FUJI_RPC_URL")"
    done
    echo "USDC.balanceOf(gateway) = $(cast call "$FUJI_USDC" "balanceOf(address)(uint256)" "$ULAK_GATEWAY" --rpc-url "$FUJI_RPC_URL")"
  else echo "ULAK_GATEWAY: not set"; fi
  if [[ -n "${INVOICE_BOOK:-}" ]] && has_code "$INVOICE_BOOK" "$L1_RPC_URL"; then
    echo "book.minter = $(cast call "$INVOICE_BOOK" "minter()(address)" --rpc-url "$L1_RPC_URL")"
    echo "book balance = $(cast balance "$INVOICE_BOOK" --rpc-url "$L1_RPC_URL") wei"
  fi
  if [[ -n "${ULAK_MINTER:-}" ]] && has_code "$ULAK_MINTER" "$L1_RPC_URL"; then
    echo "minter.gateway = $(cast call "$ULAK_MINTER" "gateway()(address)" --rpc-url "$L1_RPC_URL")"
    echo "minter.totalMintedUsdc6 = $(cast call "$ULAK_MINTER" "totalMintedUsdc6()(uint256)" --rpc-url "$L1_RPC_URL")"
    echo "nativeMinter role of minter = $(role_name "$(cast call "$NATIVE_MINTER" "readAllowList(address)(uint256)" "$ULAK_MINTER" --rpc-url "$L1_RPC_URL")")"
  fi
  echo "nativeMinter role of owner = $(role_name "$(cast call "$NATIVE_MINTER" "readAllowList(address)(uint256)" "$L1_OWNER_ADDRESS" --rpc-url "$L1_RPC_URL")")"
  if [[ -n "${RELAYER_ADDRESS:-}" ]]; then
    echo "relayer L1 balance = $(cast balance "$RELAYER_ADDRESS" --rpc-url "$L1_RPC_URL" --ether) native," \
      "txAllowList = $(role_name "$(cast call "$TX_ALLOW_LIST" "readAllowList(address)(uint256)" "$RELAYER_ADDRESS" --rpc-url "$L1_RPC_URL")")"
  fi
  ;;
*)
  sed -n '2,55p' "$0"; exit 1 ;;
esac
