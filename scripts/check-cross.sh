#!/usr/bin/env bash
# Lint the workspace for Windows or macOS from Linux, without their C toolchains or SDKs.
# Nothing is linked: build scripts get stub tools (scripts/cross/) that write empty
# outputs, so bundled SQLite and Windows resources "compile" and rustc checks our code.
# Like any build of src-tauri it also writes src-tauri/gen/schemas (gitignored), and it builds
# dist/ first when missing (src-tauri embeds it).
# Usage: scripts/check-cross.sh <target> [extra cargo args]
#   e.g. scripts/check-cross.sh x86_64-pc-windows-gnu
set -euo pipefail
cd "$(dirname "$0")/.."
target=${1:?usage: $0 <target>}
shift
if ! rustup target list --installed | grep -qx "$target"; then
  echo "Missing Rust target: rustup target add $target" >&2
  exit 1
fi
stubs=$PWD/scripts/cross
var=$(echo "$target" | tr - _)
[[ -d dist ]] || npm run --silent build:web
env "CC_$var=$stubs/cc" "AR_$var=$stubs/ar" "RC_$var=$stubs/windres" \
  cargo clippy --workspace --all-targets --locked --quiet --target "$target" \
  --target-dir target/cross "$@" -- -D warnings
