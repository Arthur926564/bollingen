#!/usr/bin/env bash
# The end-to-end tests that need nothing from Linux, against the real app on Windows
# (.github/workflows/previews.yml). One at a time: tests can't tell two running apps apart there.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "${GITHUB_ACTIONS:-}" == true ]] || { echo "This changes the time zone: CI only." >&2; exit 1; }

# The app reads the system's zone, node reads TZ. The same day and place as e2e/run.sh.
tzutil.exe //s "Romance Standard Time"
export TZ=Europe/Paris BOLLINGEN_FAKE_NOW=1796202000000

tmp=$(mktemp -d)
E2E_TMP=$(cygpath -w "$tmp")
export E2E_TMP
export BOLLINGEN_BLOCKER="dry-run:$E2E_TMP\\blocker.jsonl" BOLLINGEN_EXPORT_DIR="$E2E_TMP\\exports"

# Edge's driver refuses a webview of another version, and the machine's own driver matches its
# Edge, which can be a version ahead: get the one for the webview.
webview='HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
version=$(reg.exe query "$webview" //v pv | sed -n 's/.*REG_SZ *\([0-9.]*\).*/\1/p')
[[ -n "$version" ]] || { echo "no WebView2 on this machine" >&2; exit 1; }
curl -fsSL --retry 3 -o "$tmp/driver.zip" \
  "https://msedgedriver.microsoft.com/$version/edgedriver_win64.zip"
powershell.exe -NoProfile -Command "Expand-Archive -LiteralPath '$E2E_TMP\\driver.zip' -DestinationPath '$E2E_TMP\\driver'"
EDGE_DRIVER=$(cygpath -w "$tmp/driver/msedgedriver.exe")
export EDGE_DRIVER
"$EDGE_DRIVER" --version

files=("$@")
[[ ${#files[@]} -gt 0 ]] || files=(e2e/m{1-scaffold,3-scoreboard,4-planner,9-mini,10-recurring,11-timetable,15-a11y,16-look-back,17-mini-windows}.e2e.mjs)
node --test --test-concurrency=1 --test-reporter=spec "${files[@]}"
