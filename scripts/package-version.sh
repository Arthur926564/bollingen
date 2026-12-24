#!/usr/bin/env bash
# The Arch package's version: <version>.r<commits>.g<commit>, so an installed package says which
# commit it was built from. Refuses changes that aren't committed, unless ALLOW_DIRTY=1: then
# the version ends in .dirty. New files git doesn't know are named, and left out of the package.
set -euo pipefail
cd "$(dirname "$0")/.."

version=$(sed -n 's/^version = "\(.*\)"$/\1/p' Cargo.toml | head -1)
dirty=
if [[ -n $(git status --porcelain --untracked-files=no) ]]; then
  if [[ ${ALLOW_DIRTY:-} != 1 ]]; then
    echo "Uncommitted changes: commit them, or package them as they are with ALLOW_DIRTY=1" >&2
    exit 1
  fi
  dirty=.dirty
fi
new=$(git ls-files --others --exclude-standard)
if [[ -n $new && -z $dirty ]]; then
  printf 'Not in the package, because git does not track them:\n%s\n' "$new" >&2
fi
# 0.2.0-rc.1 becomes 0.2.0rc.1: no hyphen allowed, and pacman sorts it before 0.2.0.
echo "${version//-/}.r$(git rev-list --count HEAD).g$(git rev-parse --short HEAD)$dirty"
