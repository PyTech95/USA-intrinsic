#!/usr/bin/env bash
# Start everything for development: the database (if there is one), the API on 8100,
# the portal on 5173, and Expo for the phone app. Ctrl+C stops all of it.
set -euo pipefail
cd "$(dirname "$0")/.."

MONGO_URL="${MONGO_URL:-}"
if [ -z "$MONGO_URL" ]; then
  if (echo > /dev/tcp/127.0.0.1/27017) 2>/dev/null; then
    MONGO_URL="mongodb://127.0.0.1:27017"
    echo "Using the MongoDB on this computer."
  elif command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
    docker start client-platform-mongo >/dev/null 2>&1 || docker run -d --name client-platform-mongo -p 127.0.0.1:27017:27017 mongo:8 >/dev/null
    MONGO_URL="mongodb://127.0.0.1:27017"
    echo "Started MongoDB in Docker (container client-platform-mongo)."
    sleep 3
  else
    MONGO_URL="memory://"
    echo "No MongoDB found: the sample data lives in memory and is fresh at every start."
  fi
fi

pids=()
trap 'kill "${pids[@]}" 2>/dev/null || true' EXIT INT TERM

( cd api && ENV=local DEMO_MODE=true MONGO_URL="$MONGO_URL" .venv/bin/uvicorn app.main:create_app --factory --reload --host 0.0.0.0 --port 8100 ) &
pids+=($!)
( cd portal && npm run dev ) &
pids+=($!)

# The phone reaches the API through this computer's address on the local network.
HOST_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
HOST_IP="${HOST_IP:-$(ipconfig getifaddr en0 2>/dev/null || echo 127.0.0.1)}"
echo
echo "API      http://127.0.0.1:8100/api/v1/docs"
echo "Portal   http://127.0.0.1:5173        (sample accounts are listed on the sign-in page)"
echo "Code     the API prints the demo code for this run when it starts (\"Demo mode: ...\")."
echo "         Set DEMO_FIXED_CODE in api/.env to keep one code."
echo "Phone    Expo starts below; the app talks to http://$HOST_IP:8100"
echo
cd mobile && EXPO_PUBLIC_API_URL="http://$HOST_IP:8100" npx expo start
