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
# Windows doesn't care how a variable is spelt (EdgeWebDriver), bash does.
driver_dir=$(env | sed -n 's/^edgewebdriver=//Ip')
EDGE_DRIVER=$(cygpath -w "${driver_dir:-C:/SeleniumWebDrivers/EdgeDriver}")\\msedgedriver.exe
export E2E_TMP EDGE_DRIVER
export BOLLINGEN_BLOCKER="dry-run:$E2E_TMP\\blocker.jsonl" BOLLINGEN_EXPORT_DIR="$E2E_TMP\\exports"
# The two should be the same version, or nearly.
"$EDGE_DRIVER" --version
reg.exe query 'HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}' //v pv || true

files=("$@")
[[ ${#files[@]} -gt 0 ]] || files=(e2e/m{1-scaffold,3-scoreboard,4-planner,9-mini,10-recurring,11-timetable,15-a11y}.e2e.mjs)
node --test --test-concurrency=1 --test-reporter=spec "${files[@]}"
