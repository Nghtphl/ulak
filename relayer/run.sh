#!/usr/bin/env bash
# Runs icm-relayer v1.8.4 (Fuji C-Chain <-> Ulak L1) in Docker. The relayer key is read from
# ../.env (RELAYER_PRIVATE_KEY) and passed as ACCOUNT_PRIVATE_KEY; it is never written to
# config.json. State is kept in ./storage so restarts resume from the last processed block.
#   relayer/run.sh            start (detached)
#   relayer/run.sh logs       follow logs
#   relayer/run.sh stop       stop and remove the container
set -euo pipefail
cd "$(dirname "$0")"
NAME=ulak-icm-relayer
IMAGE=avaplatform/icm-relayer:v1.8.4
case "${1:-start}" in
start)
  set -a; . ../.env; set +a
  mkdir -p storage
  docker run -d --name "$NAME" --restart unless-stopped \
    -e ACCOUNT_PRIVATE_KEY="$RELAYER_PRIVATE_KEY" \
    -v "$PWD/config.json:/config.json:ro" -v "$PWD/storage:/data" \
    -p 127.0.0.1:8080:8080 -p 127.0.0.1:9090:9090 \
    "$IMAGE" --config-file /config.json
  ;;
logs) docker logs -f "$NAME" ;;
stop) docker rm -f "$NAME" ;;
*) echo "usage: $0 [start|logs|stop]"; exit 1 ;;
esac
