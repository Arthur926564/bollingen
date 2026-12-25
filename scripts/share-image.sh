#!/usr/bin/env bash
# Draw site/share.png, the picture a link to the landing page shows, from site/share.html.
# Needs Firefox, which runs unseen with a profile of its own.
set -euo pipefail
cd "$(dirname "$0")/.."

tmp=$(mktemp -d)
server=
trap '[[ -z $server ]] || kill "$server" 2>/dev/null || true; rm -rf "$tmp"' EXIT
touch site/share.png # the first time, site.sh has none to copy
scripts/site.sh >/dev/null
cp -r target/site "$tmp/site"
cp site/share.html "$tmp/site/"
port=8127
python3 -I -m http.server "$port" --bind 127.0.0.1 --directory "$tmp/site" >/dev/null 2>&1 &
server=$!
sleep 1
kill -0 "$server" || { echo "port $port is taken" >&2; exit 1; }
timeout 60 firefox --headless --no-remote --profile "$tmp" --window-size 1200,630 \
  --screenshot "$tmp/share.png" "http://127.0.0.1:$port/share.html" >/dev/null 2>&1 \
  || { echo "Firefox failed" >&2; exit 1; }
file "$tmp/share.png" | grep -q '1200 x 630' || { echo "no picture of 1200 × 630" >&2; exit 1; }
mv "$tmp/share.png" site/share.png
