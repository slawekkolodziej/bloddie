#!/bin/sh
# Builds blood/tiny into packages/tiny/dist or $1, as build-wasm.sh does the engine, in files that hold more and more:
# tiny.wasm, tiny.images.wasm and tiny.fx.wasm. What moves pixels is in none, since no compiled file has it.
set -eu
cd "$(dirname "$0")/.."
out=${1:-packages/tiny/dist}
tmp=$(mktemp -d "${TMPDIR:-/tmp}/bloddie.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$out"
features="--mvp-features --enable-simd --enable-bulk-memory --enable-bulk-memory-opt \
  --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals"
without() {
  cp workspace.blood package.lock "$tmp"
  rm -rf "$tmp/blood"; cp -r blood "$tmp/blood"
  for part in $2; do sed -i.old -E "s/(s\\.)?modules & dlist\\.$part != 0/false/" "$tmp"/blood/raster/*.blood; done
  rm -f "$tmp"/blood/raster/*.old
  (cd "$tmp" && BLOOD_CC="$here/scripts/cc-wasm.sh" blood build tiny --release --opt z --symbols \
    --target wasm32-unknown-unknown --emit cdylib -o "$tmp/raw.wasm") > "$tmp/log" || { cat "$tmp/log"; exit 1; }
  wasm-opt $features -O3 --converge --low-memory-unused --reorder-functions-by-name --reorder-locals \
    ${KEEP:---strip-debug} --strip-producers --strip-target-features "$tmp/raw.wasm" -o "$out/$1.wasm"
  node -e 'const b = require("fs").readFileSync(process.argv[1]), z = require("zlib")
    console.log(process.argv[1].replace(/.*\//, ""), b.length, "bytes,", z.gzipSync(b, { level: 9 }).length, "gzip,", z.brotliCompressSync(b).length, "brotli")' "$out/$1.wasm"
}
here=$PWD
without tiny "WARP FX IMAGES"
without tiny.images "WARP FX"
without tiny.fx "WARP"
