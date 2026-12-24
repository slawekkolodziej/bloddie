#!/bin/sh
# Builds blood/engine into packages/player/dist: engine.wasm, the core every page loads, and one file for
# each module in modules.txt. Prints their sizes. `--whole` makes one file with everything in it instead,
# engine.whole.wasm, which keeps its function names: for profilers, and to compare the parts with.
set -eu
cd "$(dirname "$0")/.."
rules=scripts/modules.txt
out=packages/player/dist
tmp=$(mktemp -d "${TMPDIR:-/tmp}/bloddie.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$out"

BLOOD_CC="$PWD/scripts/cc-wasm.sh" blood build engine --release --opt z --symbols \
  --target wasm32-unknown-unknown --emit cdylib -o "$tmp/raw.wasm" > "$tmp/log" || { cat "$tmp/log"; exit 1; }

# MVP first: wasm-opt would otherwise use proposals that browsers do not have.
features="--mvp-features --enable-simd --enable-bulk-memory --enable-bulk-memory-opt \
  --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals"
# Entries of modules have to stay functions. Nothing lives below address 1024, so offsets may fold into
# loads and stores.
entries=$(awk '/^[a-z]/ && $1 != "core" { for (i = 2; i <= NF; i++) print "--no-inline=*" $i "$*" }' $rules)
set -f
wasm-opt $features $entries -O3 --converge --low-memory-unused -g "$tmp/raw.wasm" -o "$tmp/whole.wasm"
set +f
if [ "${1:-}" = --whole ]; then
  cp "$tmp/whole.wasm" "$out/engine.whole.wasm"
  exit
fi

wasm-opt $features -S --print "$tmp/whole.wasm" -o /dev/null > "$tmp/whole.wat"
blood run split.main -- $rules "$tmp/whole.wat" > "$tmp/manifest"
wasm-split $features --multi-split "$tmp/whole.wasm" -g --no-placeholders --manifest "$tmp/manifest" \
  --import-namespace core --out-prefix "$tmp/" -o "$tmp/engine.wasm"

rm -f "$out"/*.wasm
for part in engine $(awk '/^[a-z]/ && $1 != "core" { print $1 }' $rules); do
  # Similar functions next to each other compress better.
  wasm-opt $features --reorder-functions-by-name --reorder-locals --strip-debug --strip-producers \
    "$tmp/$part.wasm" -o "$out/$part.wasm"
done
node -e '
  const { readFileSync } = require("node:fs"), z = require("node:zlib")
  const kb = (n) => (n / 1024).toFixed(1).padStart(6) + " KB"
  for (const file of process.argv.slice(1)) {
    const b = readFileSync(file)
    const [gzip, brotli] = [z.gzipSync(b, { level: 9 }), z.brotliCompressSync(b)]
    console.log(`${file.replace(/.*\//, "").padEnd(12)} ${kb(b.length)} ${kb(gzip.length)} gzip ${kb(brotli.length)} brotli`)
  }
' "$out"/*.wasm
