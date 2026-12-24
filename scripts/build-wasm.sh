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
  node -e '
    const { readFileSync } = require("node:fs"), z = require("node:zlib"), b = readFileSync(process.argv[1])
    console.log(`${process.argv[2]}: ${b.length} bytes, ${z.gzipSync(b, { level: 9 }).length} gzip, ${z.brotliCompressSync(b).length} brotli`)
  ' "$out/$f" "$f"
done
