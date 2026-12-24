#!/bin/sh
# Builds blood/engine to packages/player/dist/engine.wasm and prints its size.
set -eu
cd "$(dirname "$0")/.."
out=packages/player/dist
mkdir -p "$out"
blood build engine --release --target wasm32-unknown-unknown --emit cdylib -o "$out/engine.raw.wasm"
wasm-opt -O3 --enable-simd --enable-bulk-memory --enable-nontrapping-float-to-int --enable-sign-ext \
  --enable-mutable-globals --strip-debug --strip-producers "$out/engine.raw.wasm" -o "$out/engine.wasm"
for f in engine.raw.wasm engine.wasm; do
  echo "$f: $(wc -c < "$out/$f") bytes, $(gzip -9c "$out/$f" | wc -c) gzip"
done
