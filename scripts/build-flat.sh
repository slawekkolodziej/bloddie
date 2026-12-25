#!/bin/sh
# Builds blood/flatcli into packages/tiny/dist/flatcli. Its evaluator says more than the engine's; see `dlist.PENS`.
set -eu
cd "$(dirname "$0")/.."
out=${1:-$PWD/packages/tiny/dist}
mkdir -p "$out"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/bloddie.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
cp workspace.blood package.lock "$tmp"
cp -r blood "$tmp/blood"
sed -i.old 's/^pub const PENS: bool = false/pub const PENS: bool = true/' "$tmp/blood/dlist/dlist.blood"
grep -q '^pub const PENS: bool = true' "$tmp/blood/dlist/dlist.blood"
(cd "$tmp" && blood build flatcli.main --release -o "$out/flatcli") > "$tmp/log" 2>&1 || { cat "$tmp/log"; exit 1; }
