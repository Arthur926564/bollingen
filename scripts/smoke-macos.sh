#!/usr/bin/env bash
# Copies the app out of the built .dmg as a user would, checks its signature and opens it.
# For a throwaway machine (.github/workflows/previews.yml): it refuses to run anywhere else.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ "${GITHUB_ACTIONS:-}" == true ]] || { echo "This installs Bollingen: CI only." >&2; exit 1; }

bundle=target/universal-apple-darwin/release/bundle
app=/Applications/Bollingen.app
mkdir -p artifacts/smoke

mount=$(mktemp -d)
# It shows the licence and asks for agreement first.
PAGER=cat hdiutil attach -nobrowse -readonly -mountpoint "$mount" "$bundle"/dmg/*.dmg <<<Y >/dev/null
cp -R "$mount/Bollingen.app" "$app"
hdiutil detach "$mount"

[[ $(plutil -extract CFBundleIdentifier raw "$app/Contents/Info.plist") == io.github.arthur926564.bollingen ]]
[[ $(plutil -extract LSMinimumSystemVersion raw "$app/Contents/Info.plist") == 13.3 ]]
lipo "$app/Contents/MacOS/bollingen" -verify_arch x86_64 arm64
# Ad hoc: no known author, but whole. A broken seal is "damaged" on Apple chips.
codesign --verify --deep --strict --verbose=2 "$app"

export BOLLINGEN_DATA_DIR=$RUNNER_TEMP/smoke-data
# As the Finder would open it, not as a program of this shell.
open --env BOLLINGEN_DATA_DIR="$BOLLINGEN_DATA_DIR" "$app"
pid=
finish() {
  local status=$?
  if [[ $status -ne 0 ]]; then
    cat "$BOLLINGEN_DATA_DIR/bollingen.log" 2>/dev/null || true
    screencapture -x artifacts/smoke/macos-failed.png || true
  fi
  [[ -z "$pid" ]] || kill "$pid" 2>/dev/null || true
}
trap finish EXIT
for _ in $(seq 60); do [[ -s "$BOLLINGEN_DATA_DIR/deepwork.db" ]] && break; sleep 1; done
[[ -s "$BOLLINGEN_DATA_DIR/deepwork.db" ]]
pid=$(pgrep -f "^$app/Contents/MacOS/bollingen")
sleep 10
# An ordinary app, with a place in the Dock ("Foreground"), not a background one.
lsappinfo info -only ApplicationType "$pid" | tee /dev/stderr | grep -q Foreground
screencapture -x artifacts/smoke/macos-open.png || echo "::warning::no screenshot"
kill -0 "$pid"

# A second launch hands over to the first and ends.
"$app/Contents/MacOS/bollingen" --show &
second=$!
for _ in $(seq 20); do kill -0 "$second" 2>/dev/null || break; sleep 1; done
if kill -0 "$second" 2>/dev/null; then kill "$second"; echo "the second launch did not end" >&2; exit 1; fi
kill -0 "$pid"

if [[ -e "$BOLLINGEN_DATA_DIR/bollingen.log" ]]; then
  echo "the app logged an error" >&2
  exit 1
fi
echo "macOS smoke test passed"
