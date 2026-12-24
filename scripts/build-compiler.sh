#!/bin/sh
# Builds blood/precompile into packages/vite/dist/compiler.wasm. It runs in Node, so speed matters and size does not.
set -eu
cd "$(dirname "$0")/.."
out=packages/vite/dist
mkdir -p "$out"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/bloddie.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
blood build precompile --release --target wasm32-unknown-unknown --emit cdylib -o "$tmp/raw.wasm" > "$tmp/log" || { cat "$tmp/log"; exit 1; }
wasm-opt --mvp-features --enable-simd --enable-bulk-memory --enable-bulk-memory-opt --enable-nontrapping-float-to-int \
  --enable-sign-ext --enable-mutable-globals -O2 --strip-debug --strip-producers --strip-target-features "$tmp/raw.wasm" -o "$out/compiler.wasm"
ls -l "$out/compiler.wasm" | awk '{ printf "compiler.wasm %.1f KB\n", $5 / 1024 }'
