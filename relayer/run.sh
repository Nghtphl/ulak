#!/usr/bin/env bash
# Runs icm-relayer v1.8.4 (Fuji C-Chain <-> Ulak L1) in Docker. The relayer key is read from
# ../.env (RELAYER_PRIVATE_KEY) and passed as ACCOUNT_PRIVATE_KEY; it is never written to
# config.json. State is kept in the Docker volume ulak-icm-relayer-data (the image runs as UID
# 1001, which cannot write to a bind-mounted host folder) so restarts resume where they stopped.
#   relayer/run.sh            start (detached)
#   relayer/run.sh logs       follow logs
#   relayer/run.sh stop       stop and remove the container
set -euo pipefail
cd "$(dirname "$0")"
NAME=ulak-icm-relayer
IMAGE=avaplatform/icm-relayer:v1.8.4
VOLUME=ulak-icm-relayer-data
case "${1:-start}" in
start)
  set -a; . ../.env; set +a
  docker volume create "$VOLUME" >/dev/null
  docker run --rm --user 0 --entrypoint chown -v "$VOLUME:/data" "$IMAGE" 1001:1001 /data
  docker run -d --name "$NAME" --restart unless-stopped \
    -e ACCOUNT_PRIVATE_KEY="$RELAYER_PRIVATE_KEY" \
    -v "$PWD/config.json:/config.json:ro" -v "$VOLUME:/data" \
    -p 127.0.0.1:8080:8080 -p 127.0.0.1:9090:9090 \
    "$IMAGE" --config-file /config.json
  ;;
logs) docker logs -f "$NAME" ;;
stop) docker rm -f "$NAME" ;;
*) echo "usage: $0 [start|logs|stop]"; exit 1 ;;
esac
