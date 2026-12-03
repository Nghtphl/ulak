#!/usr/bin/env bash
# ICTT setup for Ulak (technical note §3.6): USDC on Fuji C-Chain -> native USDC on the Ulak L1.
#
#   script/ictt/ictt.sh <step>               dry run (default): nothing is signed or sent
#   script/ictt/ictt.sh <step> --broadcast   sends the transaction (only with the human's OK)
#
# Steps, in order:
#   home           Fuji  deployer  deploy ERC20TokenHome(FUJI_TELEPORTER_REGISTRY, deployer, 1, FUJI_USDC, 6)
#   l1-registry    L1    owner     deploy TeleporterRegistry([{1, TELEPORTER_MESSENGER}])
#   remote         L1    owner     deploy NativeTokenRemote(settings, "USDC", INITIAL_RESERVE_IMBALANCE, 0)
#   allow-mint     L1    owner     nativeMinter.setEnabled(NATIVE_TOKEN_REMOTE)
#   register       L1    owner     NativeTokenRemote.registerWithHome(fee 0)   -> wait for the relayer
#   collateral     Fuji  deployer  approve + addCollateral(collateralNeeded)   -> CollateralAdded(remaining 0)
#   test-transfer  Fuji  deployer  send 0.5 USDC to TREASURY_ADDRESS on the L1 -> expect 5e17 native
#   status               -         read-only checks of everything above
#
# Why not `forge script`: Foundry runs scripts in a local EVM that cannot execute Avalanche's
# stateful precompiles (Warp at 0x0200..05, nativeMinter at 0x0200..01), and the ICTT and
# registry constructors call Warp. The dry run here uses the real node instead:
# `forge create` without --broadcast and `cast estimate` both run eth_estimateGas on the chain.
#
# Keys come from ../.env: PRIVATE_KEY (Fuji deployer) and L1_OWNER_PRIVATE_KEY (L1 owner,
# defaults to PRIVATE_KEY when the owner is the deployer). They are never printed.
set -euo pipefail
cd "$(dirname "$0")/../.."
set -a; . ../.env; set +a

STEP="${1:-}"
BROADCAST=0
[[ "${2:-}" == "--broadcast" ]] && BROADCAST=1

L1_OWNER_ADDRESS="${L1_OWNER_ADDRESS:-$DEPLOYER_ADDRESS}"
L1_OWNER_PRIVATE_KEY="${L1_OWNER_PRIVATE_KEY:-$PRIVATE_KEY}"
NATIVE_MINTER=0x0200000000000000000000000000000000000001
TEST_AMOUNT=500000            # 0.5 USDC
NATIVE_MINT_REQUIRED_GAS=135000 # icm-contracts v1.0.9 tests/utils/constants.go DefaultNativeTokenRequiredGas
ICTT=lib/icm-contracts/contracts

need() { for v in "$@"; do [[ -n "${!v:-}" ]] || { echo "missing $v in .env" >&2; exit 1; }; done; }
chain_check() { # rpc expected_chain_id
  local got; got=$(cast chain-id --rpc-url "$1")
  [[ "$got" == "$2" ]] || { echo "RPC chain id $got != expected $2" >&2; exit 1; }
}

# deploy <rpc> <from> <keyvar> <path:Contract> <constructor args...>
deploy() {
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

# tx <rpc> <from> <keyvar> <to> <sig> <args...>
tx() {
  local rpc=$1 from=$2 keyvar=$3; shift 3
  if ((BROADCAST)); then
    cast send --rpc-url "$rpc" --private-key "${!keyvar}" "$@"
  else
    echo "dry run OK, eth_estimateGas = $(cast estimate --rpc-url "$rpc" --from "$from" "$@")"
  fi
}

case "$STEP" in
home)
  need FUJI_RPC_URL DEPLOYER_ADDRESS FUJI_TELEPORTER_REGISTRY FUJI_USDC
  chain_check "$FUJI_RPC_URL" 43113
  [[ $(cast call "$FUJI_USDC" "decimals()(uint8)" --rpc-url "$FUJI_RPC_URL") == 6 ]]
  deploy "$FUJI_RPC_URL" "$DEPLOYER_ADDRESS" PRIVATE_KEY \
    "$ICTT/ictt/TokenHome/ERC20TokenHome.sol:ERC20TokenHome" \
    "$FUJI_TELEPORTER_REGISTRY" "$DEPLOYER_ADDRESS" 1 "$FUJI_USDC" 6
  ;;
l1-registry)
  need L1_RPC_URL L1_CHAIN_ID TELEPORTER_MESSENGER
  chain_check "$L1_RPC_URL" "$L1_CHAIN_ID"
  [[ $(cast code "$TELEPORTER_MESSENGER" --rpc-url "$L1_RPC_URL") != 0x ]] || { echo "no TeleporterMessenger on L1" >&2; exit 1; }
  deploy "$L1_RPC_URL" "$L1_OWNER_ADDRESS" L1_OWNER_PRIVATE_KEY \
    "$ICTT/teleporter/registry/TeleporterRegistry.sol:TeleporterRegistry" \
    "[(1,$TELEPORTER_MESSENGER)]"
  ;;
remote)
  need L1_RPC_URL L1_CHAIN_ID L1_TELEPORTER_REGISTRY TOKEN_HOME FUJI_C_BLOCKCHAIN_ID_HEX INITIAL_RESERVE_IMBALANCE
  chain_check "$L1_RPC_URL" "$L1_CHAIN_ID"
  deploy "$L1_RPC_URL" "$L1_OWNER_ADDRESS" L1_OWNER_PRIVATE_KEY \
    "$ICTT/ictt/TokenRemote/NativeTokenRemote.sol:NativeTokenRemote" \
    "($L1_TELEPORTER_REGISTRY,$L1_OWNER_ADDRESS,1,$FUJI_C_BLOCKCHAIN_ID_HEX,$TOKEN_HOME,6)" \
    USDC "$INITIAL_RESERVE_IMBALANCE" 0
  ;;
allow-mint)
  need L1_RPC_URL L1_CHAIN_ID NATIVE_TOKEN_REMOTE
  chain_check "$L1_RPC_URL" "$L1_CHAIN_ID"
  [[ $(cast call $NATIVE_MINTER "readAllowList(address)(uint256)" "$L1_OWNER_ADDRESS" --rpc-url "$L1_RPC_URL") == 2 ]] \
    || { echo "L1 owner is not nativeMinter Admin" >&2; exit 1; }
  tx "$L1_RPC_URL" "$L1_OWNER_ADDRESS" L1_OWNER_PRIVATE_KEY $NATIVE_MINTER "setEnabled(address)" "$NATIVE_TOKEN_REMOTE"
  ;;
register)
  need L1_RPC_URL L1_CHAIN_ID NATIVE_TOKEN_REMOTE
  chain_check "$L1_RPC_URL" "$L1_CHAIN_ID"
  tx "$L1_RPC_URL" "$L1_OWNER_ADDRESS" L1_OWNER_PRIVATE_KEY "$NATIVE_TOKEN_REMOTE" \
    "registerWithHome((address,uint256))" "(0x0000000000000000000000000000000000000000,0)"
  ;;
collateral)
  need FUJI_RPC_URL TOKEN_HOME NATIVE_TOKEN_REMOTE L1_BLOCKCHAIN_ID_HEX FUJI_USDC INITIAL_RESERVE_IMBALANCE
  chain_check "$FUJI_RPC_URL" 43113
  S=$(cast call "$TOKEN_HOME" "getRemoteTokenTransferrerSettings(bytes32,address)((bool,uint256,uint256,bool))" \
      "$L1_BLOCKCHAIN_ID_HEX" "$NATIVE_TOKEN_REMOTE" --rpc-url "$FUJI_RPC_URL")
  echo "remote settings on home (registered, collateralNeeded, multiplier, multiplyOnRemote): $S"
  [[ "$S" == "(true, "* ]] || { echo "remote not registered yet: wait for the relayer after 'register'" >&2; exit 1; }
  NEED=$(echo "$S" | awk -F', ' '{print $2}' | awk '{print $1}')
  EXPECT=$(python3 -I -c "print($INITIAL_RESERVE_IMBALANCE // 10**12)")
  [[ "$NEED" == "$EXPECT" ]] || { echo "collateralNeeded $NEED != expected $EXPECT" >&2; exit 1; }
  tx "$FUJI_RPC_URL" "$DEPLOYER_ADDRESS" PRIVATE_KEY "$FUJI_USDC" "approve(address,uint256)" "$TOKEN_HOME" "$NEED"
  if ((BROADCAST)); then
    tx "$FUJI_RPC_URL" "$DEPLOYER_ADDRESS" PRIVATE_KEY "$TOKEN_HOME" \
      "addCollateral(bytes32,address,uint256)" "$L1_BLOCKCHAIN_ID_HEX" "$NATIVE_TOKEN_REMOTE" "$NEED"
  else
    echo "dry run: addCollateral needs the approval on chain first; it is estimated after --broadcast of approve"
  fi
  ;;
test-transfer)
  need FUJI_RPC_URL TOKEN_HOME NATIVE_TOKEN_REMOTE L1_BLOCKCHAIN_ID_HEX FUJI_USDC TREASURY_ADDRESS
  chain_check "$FUJI_RPC_URL" 43113
  tx "$FUJI_RPC_URL" "$DEPLOYER_ADDRESS" PRIVATE_KEY "$FUJI_USDC" "approve(address,uint256)" "$TOKEN_HOME" $TEST_AMOUNT
  if ((BROADCAST)); then
    tx "$FUJI_RPC_URL" "$DEPLOYER_ADDRESS" PRIVATE_KEY "$TOKEN_HOME" \
      "send((bytes32,address,address,address,uint256,uint256,uint256,address),uint256)" \
      "($L1_BLOCKCHAIN_ID_HEX,$NATIVE_TOKEN_REMOTE,$TREASURY_ADDRESS,0x0000000000000000000000000000000000000000,0,0,$NATIVE_MINT_REQUIRED_GAS,0x0000000000000000000000000000000000000000)" \
      $TEST_AMOUNT
  else
    echo "dry run: send needs the approval on chain first"
  fi
  ;;
status)
  echo "Fuji chain id: $(cast chain-id --rpc-url "$FUJI_RPC_URL")"
  if [[ -n "${TOKEN_HOME:-}" && -n "${NATIVE_TOKEN_REMOTE:-}" && -n "${L1_BLOCKCHAIN_ID_HEX:-}" ]]; then
    echo "home settings for remote: $(cast call "$TOKEN_HOME" "getRemoteTokenTransferrerSettings(bytes32,address)((bool,uint256,uint256,bool))" "$L1_BLOCKCHAIN_ID_HEX" "$NATIVE_TOKEN_REMOTE" --rpc-url "$FUJI_RPC_URL")"
  fi
  if [[ -n "${L1_RPC_URL:-}" ]]; then
    echo "L1 chain id: $(cast chain-id --rpc-url "$L1_RPC_URL")"
    [[ -n "${NATIVE_TOKEN_REMOTE:-}" ]] && {
      echo "remote minter role: $(cast call $NATIVE_MINTER "readAllowList(address)(uint256)" "$NATIVE_TOKEN_REMOTE" --rpc-url "$L1_RPC_URL")"
      echo "remote collateralized: $(cast call "$NATIVE_TOKEN_REMOTE" "getIsCollateralized()(bool)" --rpc-url "$L1_RPC_URL")"
      echo "remote totalNativeAssetSupply: $(cast call "$NATIVE_TOKEN_REMOTE" "totalNativeAssetSupply()(uint256)" --rpc-url "$L1_RPC_URL")"
    }
    [[ -n "${TREASURY_ADDRESS:-}" ]] && echo "treasury L1 balance: $(cast balance "$TREASURY_ADDRESS" --rpc-url "$L1_RPC_URL")"
  fi
  ;;
*)
  sed -n '2,20p' "$0"; exit 1 ;;
esac
