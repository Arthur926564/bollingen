#!/usr/bin/env bash
# Put the landing page together in target/site: site/, plus the screenshots, icon and fonts
# the repo already has. `make site` then serves it on this computer.
set -euo pipefail
cd "$(dirname "$0")/.."

out=target/site
rm -rf "$out"
mkdir -p "$out"/{fonts,screenshots}
cp site/index.html site/style.css site/*.js site/share.png assets/icon.svg "$out/"
# Every picture and font the page names; one that is missing stops the build.
grep -oE 'screenshots/[a-z-]+\.png' site/index.html | sort -u | while read -r f; do
  cp "docs/$f" "$out/$f"
done
grep -oE 'fonts/[a-z0-9-]+\.woff2' site/style.css | sort -u | while read -r f; do
  file=${f#fonts/}
  cp "node_modules/@fontsource/${file%%-latin-*}/files/$file" "$out/$f"
done
rm "$out/day.test.js"
cp node_modules/@fontsource/ibm-plex-sans/LICENSE "$out/fonts/LICENSE"
echo "$out"
