#!/bin/sh
# Builds blood/engine to packages/player/dist/engine.wasm and prints its size. With `--names` it keeps
# function names, for profilers and size reports, and writes engine.names.wasm instead.
set -eu
cd "$(dirname "$0")/.."
out=packages/player/dist
name=engine
keep="--strip-debug --strip-producers"
symbols=
if [ "${1:-}" = --names ]; then
  name=engine.names keep=-g symbols=--symbols
fi
mkdir -p "$out"
BLOOD_CC="$PWD/scripts/cc-wasm.sh" blood build engine --release --opt z $symbols \
  --target wasm32-unknown-unknown --emit cdylib -o "$out/$name.raw.wasm"
# Nothing lives below address 1024, so offsets may fold into loads and stores.
wasm-opt -Os --low-memory-unused --enable-simd --enable-bulk-memory --enable-nontrapping-float-to-int \
  --enable-sign-ext --enable-mutable-globals $keep "$out/$name.raw.wasm" -o "$out/$name.wasm"
rm "$out/$name.raw.wasm"
node -e '
  const { readFileSync } = require("node:fs"), z = require("node:zlib"), b = readFileSync(process.argv[1])
  const kb = n => (n / 1024).toFixed(1) + " KB"
  console.log(`${process.argv[1]}: ${kb(b.length)}, ${kb(z.gzipSync(b, { level: 9 }).length)} gzip, ${kb(z.brotliCompressSync(b).length)} brotli`)
' "$out/$name.wasm"
