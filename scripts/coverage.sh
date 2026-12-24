#!/usr/bin/env bash
# Line coverage of the logic: the Rust core and helper, and src/. Fails when one falls below its
# floor in coverage.json. Raise a floor when coverage has grown; lowering one needs a reason in
# the commit. Needs `rustup component add llvm-tools` and
# `cargo install cargo-llvm-cov --locked` (`--root .devroot/cargo` keeps it in the project).
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$PWD/.devroot/cargo/bin:$PATH"
command -v cargo-llvm-cov >/dev/null || { echo "Missing cargo-llvm-cov: cargo install cargo-llvm-cov --locked" >&2; exit 1; }
out=$PWD/target/coverage
rm -rf "$out"
mkdir -p "$out"

# Test files would count as covered code: leave them out.
cargo llvm-cov --quiet --locked -p bollingen-core -p bollingen-blockproto -p bollingen-blockd \
  --ignore-filename-regex '(tests?\.rs$|/tests/|/examples/)' \
  --json --summary-only --output-path "$out/rust.json" >"$out/rust.log" 2>&1 &
rust=$!
npx vitest run --coverage --coverage.reporter=json-summary \
  --coverage.reportsDirectory="$out/web" >"$out/web.log" 2>&1 &
web=$!
wait "$rust" || { cat "$out/rust.log" >&2; exit 1; }
wait "$web" || { cat "$out/web.log" >&2; exit 1; }

node --input-type=module - "$out" <<'JS'
import { readFileSync } from "node:fs";
const read = (path) => JSON.parse(readFileSync(path, "utf8"));
const out = process.argv[2];
const floors = read("coverage.json");
const measured = {
  rust: read(`${out}/rust.json`).data[0].totals.lines.percent,
  web: read(`${out}/web/coverage-summary.json`).total.lines.pct,
};
for (const [name, percent] of Object.entries(measured)) {
  const floor = floors[name];
  console.log(`coverage: ${name} ${percent.toFixed(1)}% of lines (floor ${floor}%)`);
  if (percent < floor) {
    console.error(`${name} coverage fell below its floor: test what you added.`);
    process.exitCode = 1;
  } else if (percent >= floor + 1) {
    console.log(`  You can raise "${name}" in coverage.json to ${Math.floor(percent * 2) / 2}.`);
  }
}
JS
