#!/usr/bin/env bash
set -euo pipefail

next dev --port 8080 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' INT TERM

until curl -sf -o /dev/null http://localhost:8080; do
  sleep 0.3
done

osascript <<'EOF' || true
tell application "Google Chrome"
  activate
  open location "http://localhost:8080"
  delay 1
  execute front window's active tab javascript "localStorage.clear(); sessionStorage.clear(); location.replace('http://localhost:8080');"
end tell
EOF

wait "$pid"
