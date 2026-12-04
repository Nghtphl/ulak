# Sourced by relayer/deliver.sh and relayer/watchdog.sh. One function for every L1 read:
#   l1 <cast subcommand and args>      e.g. l1 call <addr> "messageReceived(bytes32)(bool)" <id>
# The managed L1 RPC answers HTTP 429 after a burst of calls, so:
# - at most one call every L1_MIN_GAP seconds (default 10), across all our scripts: the time of
#   the last call is kept in relayer/.l1-last-call;
# - a failed call (429 or any other error) is retried after 30, 60 and 120 s.
# Prints the result on stdout and returns 0, or returns 1 after the last attempt. The last error
# is in $L1_LAST_ERROR. Needs L1_RPC_URL. Set L1_LOG to a function name to be told about retries.

L1_MIN_GAP=${L1_MIN_GAP:-10}
L1_STAMP="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/.l1-last-call"
L1_LAST_ERROR=""

l1_wait_turn() {
  local last now gap
  last=$(cat "$L1_STAMP" 2>/dev/null || echo 0)
  now=$(date +%s)
  gap=$((last + L1_MIN_GAP - now))
  if [ "$gap" -gt 0 ]; then sleep "$gap"; fi
  date +%s >"$L1_STAMP"
}

l1() {
  local out errf back
  errf=$(mktemp)
  for back in 0 30 60 120; do
    if [ "$back" -gt 0 ]; then
      if [ -n "${L1_LOG:-}" ]; then "$L1_LOG" "L1 RPC error ($L1_LAST_ERROR); waiting ${back}s"; fi
      sleep "$back"
    fi
    l1_wait_turn
    if out=$(cast "$@" --rpc-url "$L1_RPC_URL" 2>"$errf"); then
      rm -f "$errf"; echo "$out"; return 0
    fi
    if grep -q "429" "$errf"; then L1_LAST_ERROR="HTTP 429 rate limit"; else L1_LAST_ERROR=$(tr '\n' ' ' <"$errf" | sed -E 's#https?://[^ ]+#<rpc>#g' | cut -c1-160); fi
  done
  rm -f "$errf"
  return 1
}
