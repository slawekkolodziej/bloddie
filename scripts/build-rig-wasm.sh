#!/bin/sh
# Builds blood/rig into FILE: the state machine of compiled files, which a page loads when such a file comes near.
# packages/tiny/build.ts calls it.
set -eu
out=$(realpath -m "$1")
cd "$(dirname "$0")/.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/bloddie.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
BLOOD_CC="$PWD/scripts/cc-wasm.sh" blood build rig --release --opt z --symbols \
  --target wasm32-unknown-unknown --emit cdylib -o "$tmp/raw.wasm" > "$tmp/log" || { cat "$tmp/log"; exit 1; }
wasm-opt --mvp-features --enable-simd --enable-bulk-memory --enable-bulk-memory-opt --enable-nontrapping-float-to-int \
  --enable-sign-ext --enable-mutable-globals -Oz --converge --low-memory-unused --reorder-functions-by-name --reorder-locals \
  --strip-debug --strip-producers --strip-target-features "$tmp/raw.wasm" -o "$out"
