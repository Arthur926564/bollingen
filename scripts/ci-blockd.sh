#!/usr/bin/env bash
# Installs the site-blocking helper as the packages do and drives it for real: systemd unit,
# root, the real /etc/hosts. Runs only on a throwaway CI machine (the `helper` job in
# .github/workflows/ci.yml); never on a computer anyone uses.
#
# Checks: the unit verifies cleanly and scores <= 2.0 on `systemd-analyze security`; a block
# reaches the resolver; it ends on lease expiry, on Clear, on stop, after SIGKILL and when
# /etc/hosts is replaced by a rename; other users can't reach the socket; /etc/hosts is
# byte-for-byte what it was after each.
set -euo pipefail

if [ "${GITHUB_ACTIONS:-}" != true ]; then
  echo "ci-blockd.sh installs a root service and edits /etc/hosts: it runs only in CI." >&2
  exit 2
fi

uid=$(id -u)
unit="bollingen-blockd@$uid.service"
sock=/run/bollingen-blockd/blockd.sock
# Taken once the helper is up: at start it normalises a file that held a section (a crashed
# run's), and the checks compare against what it keeps.
original=$(mktemp)

step() { echo "::group::$*"; }
done_() { echo "::endgroup::"; }
fail() {
  echo "::error::$*"
  sudo systemctl status "$unit" --no-pager || true
  sudo journalctl -u "$unit" --no-pager -n 50 || true
  exit 1
}

# One request, one JSON line back (the helper's protocol).
ask() {
  python3 - "$sock" "$1" <<'EOF'
import socket, sys
s = socket.socket(socket.AF_UNIX)
s.settimeout(5)
s.connect(sys.argv[1])
s.sendall((sys.argv[2] + "\n").encode())
print(s.makefile().readline().strip())
EOF
}

apply() { ask '{"op":"apply","domains":["example.com","www.example.com"],"leaseSecs":'"$1"'}'; }

# Through the resolver, as a browser would see it (IPv4: `hosts` may answer `::` first).
blocked() { getent ahostsv4 example.com | grep -q '^0\.0\.0\.0 '; }

# /etc/hosts must be exactly what it was.
pristine() {
  sudo diff -u "$original" /etc/hosts || fail "/etc/hosts differs after: $1"
}

# Until the helper answers (up to 10 s).
wait_up() {
  for _ in $(seq 50); do
    if [ -S "$sock" ] && ask '{"op":"status"}' 2>/dev/null | grep -q '"ok":true'; then
      return 0
    fi
    sleep 0.2
  done
  fail "the helper did not come up"
}

# Until `cond` holds (up to $2 s).
wait_for() {
  for _ in $(seq $(($2 * 5))); do
    if eval "$1"; then return 0; fi
    sleep 0.2
  done
  fail "timed out waiting for: $1"
}

step "Install"
cargo build --release --locked -p bollingen-blockd
sudo install -Dm755 target/release/bollingen-blockd /usr/bin/bollingen-blockd
sudo install -Dm644 packaging/bollingen-blockd@.service \
  /etc/systemd/system/bollingen-blockd@.service
sudo systemctl daemon-reload
done_

step "The unit verifies cleanly and is hardened"
# `verify` exits 0 on warnings: any output at all is a failure.
# --recursive-errors=no: only this unit, not whatever the runner image's other units say.
out=$(sudo systemd-analyze verify --recursive-errors=no "$unit" 2>&1 || true)
[ -z "$out" ] || fail "systemd-analyze verify: $out"
sudo systemd-analyze security --no-pager "$unit" | tail -1
# The threshold is the exposure score times ten.
sudo systemd-analyze security --threshold=20 "$unit" >/dev/null ||
  fail "exposure score above 2.0"
done_

step "Turn on, block, lease runs out"
sudo systemctl enable --now "$unit"
wait_up
sudo cat /etc/hosts >"$original"
apply 3 | grep -q '"ok":true' || fail "apply refused"
blocked || fail "example.com does not resolve to 0.0.0.0"
wait_for '! blocked' 10
pristine "the lease ran out"
done_

step "Clear"
apply 60 >/dev/null
blocked || fail "not blocked"
ask '{"op":"clear"}' | grep -q '"ok":true' || fail "clear refused"
pristine "clear"
done_

step "Other users can't reach the socket"
# The socket's mode refuses them: the error must be exactly that.
sudo -u nobody python3 - "$sock" <<'EOF' || fail "user nobody was not refused by the socket's mode"
import socket, sys
try:
    socket.socket(socket.AF_UNIX).connect(sys.argv[1])
except PermissionError:
    sys.exit(0)
sys.exit(1)
EOF
# And with the mode opened up, the helper itself refuses them (SO_PEERCRED): no answer.
sudo chmod 666 "$sock"
reply=$(sudo -u nobody python3 - "$sock" <<'EOF'
import socket, sys
s = socket.socket(socket.AF_UNIX)
s.settimeout(5)
s.connect(sys.argv[1])
try:
    s.sendall(b'{"op":"status"}\n')
    print(s.makefile().readline().strip())
except (BrokenPipeError, ConnectionResetError):
    pass  # closed on us: refused
EOF
)
sudo chmod 600 "$sock"
[ -z "$reply" ] || fail "the helper answered user nobody: $reply"
ask '{"op":"status"}' | grep -q '"ok":true' || fail "the helper stopped answering its user"
done_

step "Killed mid-block: restarted, unblocked"
apply 60 >/dev/null
blocked || fail "not blocked"
sudo systemctl kill -s KILL "$unit"
wait_for '! blocked' 10
wait_up
pristine "SIGKILL"
done_

step "/etc/hosts replaced by a rename: the helper restarts on the new file"
before=$(systemctl show -p NRestarts --value "$unit")
apply 60 >/dev/null
blocked || fail "not blocked"
sudo cp /etc/hosts /etc/hosts.bollingen-ci
sudo mv /etc/hosts.bollingen-ci /etc/hosts
wait_for '[ "$(systemctl show -p NRestarts --value '"$unit"')" -gt '"$before"' ]' 10
wait_up
wait_for '! blocked' 10
pristine "rename-over"
# And it still works on the new file.
apply 3 >/dev/null
blocked || fail "not blocked after the restart"
ask '{"op":"clear"}' >/dev/null
pristine "clear after the restart"
done_

step "Stop with a block on: stopping clears it"
apply 60 >/dev/null
blocked || fail "not blocked"
sudo systemctl disable --now "$unit"
pristine "stop"
done_

echo "helper: all green"
