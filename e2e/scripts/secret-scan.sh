#!/usr/bin/env bash
# Fails if any secret value from .env / frontend/.env.local appears in tracked or staged files, or in
# the whole git history (son_rotus gate 6). Prints only the variable NAME and the file, never a value.
set -uo pipefail
cd "$(dirname "$0")/../.."
found=0; CHECKED=0
check() { # name value
  local name=$1 val=$2
  [ ${#val} -lt 16 ] && return 0
  CHECKED=$((CHECKED+1))
  local v=${val#0x}
  if git grep -I -l -i -F -e "$v" -- . ':!*.png' >/dev/null 2>&1; then echo "LEAK in working tree: $name in $(git grep -I -l -i -F -e "$v" | head -3 | tr '\n' ' ')"; found=1; fi
  if git diff --cached -U0 | grep -i -F -q -e "$v"; then echo "LEAK staged: $name"; found=1; fi
  if git log --all -p -S"$v" --format='%h' 2>/dev/null | grep -q .; then echo "LEAK in history: $name"; found=1; fi
}
for f in .env frontend/.env.local; do
  [ -f "$f" ] || continue
  while IFS='=' read -r k v; do
    [[ "$k" =~ (PRIVATE_KEY|SECRET|API_KEY|TOKEN|MNEMONIC) ]] || continue
    v=${v%\"}; v=${v#\"}
    check "$k" "$v"
  done < <(grep -E '^[A-Z0-9_]+=' "$f")
done
# Generic patterns in tracked files
if git grep -I -n -E '(PRIVATE_KEY|MNEMONIC)=["]?0x[0-9a-fA-F]{64}' -- . ':!*.png' | grep -v '\.env\.example' | head -3 | grep -q .; then echo "LEAK: assignment of a 32-byte key in a tracked file"; found=1; fi
[ $found -eq 0 ] && echo "secret scan: clean ($CHECKED secret values checked in the tree, the index and all history)" || exit 1
