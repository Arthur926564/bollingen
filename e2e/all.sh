#!/usr/bin/env bash
# The whole e2e suite, in groups side by side. Each e2e/run.sh has its own X server, D-Bus
# session and folders, so groups can't meet. E2E_JOBS sets how many (default 4).
# A group's output is shown when it ends, whole, so the groups don't mix.
set -euo pipefail
cd "$(dirname "$0")/.."

jobs=${E2E_JOBS:-4}
logs=$(mktemp -d "${TMPDIR:-/tmp}/bollingen-e2e-logs.XXXXXX")
trap 'rm -rf "$logs"' EXIT
trap 'exit 130' INT TERM

# Biggest file first, one to each group in turn: size is a fair guess at time.
mapfile -t files < <(ls -S e2e/m[0-9]*.e2e.mjs)
group() {
  local mine=()
  for ((i = $1; i < ${#files[@]}; i += jobs)); do mine+=("${files[i]}"); done
  [[ ${#mine[@]} -eq 0 ]] || e2e/run.sh "${mine[@]}"
}

pids=()
for ((g = 0; g < jobs; g++)); do
  group "$g" >"$logs/$g" 2>&1 &
  pids+=($!)
done
failed=0
for ((g = 0; g < jobs; g++)); do
  wait "${pids[g]}" || failed=1
  cat "$logs/$g"
done
count() { cat "$logs"/* | awk -v k="$1" '$1 == "ℹ" && $2 == k { n += $3 } END { print n + 0 }'; }
echo "e2e: $(count pass) of $(count tests) tests passed, $(count skipped) skipped"
[[ $(count tests) -gt 0 ]] || { echo "e2e: no test ran" >&2; exit 1; }
exit "$failed"
