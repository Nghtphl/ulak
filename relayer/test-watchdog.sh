#!/usr/bin/env bash
# Offline test of watchdog.sh's restart rules with fake docker and curl (no container is touched).
#   relayer/test-watchdog.sh
set -uo pipefail
cd "$(dirname "$0")" || exit 1
T=$(mktemp -d); trap 'rm -r "$T"' EXIT
mkdir "$T/bin"
cat >"$T/bin/docker" <<'F'
#!/usr/bin/env bash
case "$1 $3" in
  "inspect {{.State.Status}}") s=$(cat "$FAKE/state"); [ "$s" = missing ] && exit 1; echo "$s" ;;
  "inspect {{.State.StartedAt}}") cat "$FAKE/started" ;;
  *) echo "$*" >>"$FAKE/calls"; [ "$1" = start ] && cat "$FAKE/after" >"$FAKE/state" ;;
esac
F
printf '#!/usr/bin/env bash\nprintf 503\n' >"$T/bin/curl"
chmod +x "$T/bin/docker" "$T/bin/curl"
export PATH="$T/bin:$PATH" FAKE=$T WATCHDOG_LOG=$T/log WATCHDOG_SOURCE_ONLY=1 WATCHDOG_POLL=0
. ./watchdog.sh
fails=0
starts() { if [ -f "$T/calls" ]; then grep -c '^start' "$T/calls"; else echo 0; fi; }
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: expected $3, got $2"; fails=$((fails + 1)); fi; }
set_state() { echo "$1" >"$T/state"; echo "$2" >"$T/after"; }

export WATCHDOG_NOW=1000000
date -u -r $((WATCHDOG_NOW - 30)) '+%Y-%m-%dT%H:%M:%S.000Z' >"$T/started"
set_state running running; ensure_relayer
check "running relayer (health 503) is not touched" "$(starts)" 0
set_state restarting running; ensure_relayer
check "restarting is left to Docker" "$(starts)" 0
set_state exited running; ensure_relayer
check "stopped relayer is started" "$(starts)" 1
set_state exited exited; WATCHDOG_NOW=$((1000000 + 60)) ensure_relayer
check "no second start within the backoff (60 s later)" "$(starts)" 1
WATCHDOG_NOW=$((1000000 + 299)) ensure_relayer
check "still none at 299 s" "$(starts)" 1
WATCHDOG_NOW=$((1000000 + 300)) ensure_relayer
check "second start after 300 s" "$(starts)" 2
check "backoff doubled to 600" "$BACKOFF" 600
WATCHDOG_NOW=$((1000000 + 300 + 599)) ensure_relayer
check "no third start within 600 s" "$(starts)" 2
WATCHDOG_NOW=$((1000000 + 900)) ensure_relayer
check "third start after 600 s more" "$(starts)" 3
check "backoff 1200" "$BACKOFF" 1200
# Healthy for 10 minutes resets the backoff.
export WATCHDOG_NOW=$((1000000 + 5000))
date -u -r $((WATCHDOG_NOW - 601)) '+%Y-%m-%dT%H:%M:%S.000Z' >"$T/started"
set_state running running; ensure_relayer
check "10 min healthy resets the backoff" "$BACKOFF" 300
[ "$fails" -eq 0 ] && echo "all watchdog checks passed" || { echo "$fails failed"; exit 1; }
