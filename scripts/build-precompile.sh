#!/bin/sh
# Builds blood/precompile into packages/core/dist/precompile.wasm. It runs in Node, so speed matters and size does not.
set -eu
cd "$(dirname "$0")/.."
out=packages/core/dist
mkdir -p "$out"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/bloddie.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
# A workspace of its own, in which strokes stay lines; see `dlist.PENS`.
cp workspace.blood package.lock "$tmp"
cp -r blood "$tmp/blood"
sed -i.old 's/^pub const PENS: bool = false/pub const PENS: bool = true/' "$tmp/blood/dlist/dlist.blood"
grep -q '^pub const PENS: bool = true' "$tmp/blood/dlist/dlist.blood"
(cd "$tmp" && blood build precompile --release --target wasm32-unknown-unknown --emit cdylib -o "$tmp/raw.wasm") > "$tmp/log" || { cat "$tmp/log"; exit 1; }
features="--mvp-features --enable-simd --enable-bulk-memory --enable-bulk-memory-opt --enable-nontrapping-float-to-int \
  --enable-sign-ext --enable-mutable-globals"
wasm-opt $features -O2 --strip-debug --strip-producers --strip-target-features -S --print "$tmp/raw.wasm" -o /dev/null > "$tmp/whole.wat"
# Whoever starts it brings the memory, and says with that how much it may take: a file has to fail before a build is killed, or the
# isolate of a server that has 128 MB. 2 GB is more than any file of the corpus needs. Imports come first.
sed '/^ (memory /d; 0,/^ (/s/^ (/ (import "env" "memory" (memory $0 17 32768))\n (/' "$tmp/whole.wat" > "$tmp/open.wat"
grep -q '^ (memory \$0 17)$' "$tmp/whole.wat"
wasm-opt $features --strip-debug "$tmp/open.wat" -o "$out/precompile.wasm"
ls -l "$out/precompile.wasm" | awk '{ printf "precompile.wasm %.1f KB\n", $5 / 1024 }'
