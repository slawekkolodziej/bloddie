#!/bin/sh
# Builds blood/engine into packages/player/dist: engine.wasm, the core every page loads, and one file for
# each module in modules.txt. Prints their sizes. engine.whole.wasm has everything in one file and keeps the
# function names. It is not shipped: it is for profilers, and for the tests to compare the parts with.
set -eu
cd "$(dirname "$0")/.."
rules=scripts/modules.txt
out=packages/player/dist
core=engine
if [ "${1:-}" = --linked ]; then
  core=core
  out=packages/player/dist/linked
fi
scripts/modules.sh
tmp=$(mktemp -d "${TMPDIR:-/tmp}/bloddie.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$out"

# In a workspace of its own, without what only .riv files have.
cp workspace.blood package.lock "$tmp"
cp -r blood "$tmp/blood"
sed -i.old 's/^pub const BUILT: u32 = .*/pub const BUILT: u32 = 0xFFFF_FFFF ^ MESH ^ SOFT/' "$tmp/blood/dlist/dlist.blood"
grep -qxF 'pub const BUILT: u32 = 0xFFFF_FFFF ^ MESH ^ SOFT' "$tmp/blood/dlist/dlist.blood"
here=$PWD
if [ "$core" = core ]; then . scripts/linked.sh; fi
(cd "$tmp" && BLOOD_CC="$here/scripts/cc-wasm.sh" blood build engine --release --opt z --symbols \
  --target wasm32-unknown-unknown --emit cdylib -o "$tmp/raw.wasm") > "$tmp/log" || { cat "$tmp/log"; exit 1; }

scripts/split-wasm.sh "$rules" "$tmp/raw.wasm" "$tmp" "$core"
build=$(sha256sum "$tmp/whole.wasm" | cut -c1-8)
features="--mvp-features --enable-simd --enable-bulk-memory --enable-bulk-memory-opt \
  --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals --enable-reference-types"

# Those of .riv files are from packages/rive.
find "$out" -maxdepth 1 -name '*.wasm' ! -name 'riv*.wasm' -delete
for part in "$core" $(awk '/^[a-z]/ && $1 != "core" { print $1 }' "$rules"); do
  # Worth 0.5 KB in the interpreter, which has no loops over pixels, and nothing in the others.
  [ $part != expr ] || wasm-opt $features --flatten --rereloop -Oz -Oz --low-memory-unused --reorder-locals \
    "$tmp/$part.wasm" -o "$tmp/$part.wasm"
  wasm-opt $features --strip-debug --strip-producers --strip-target-features "$tmp/$part.wasm" -o "$out/$part.wasm"
done
printf '\000\016\005build%s' "$build" >> "$out/$core.wasm"
node -e '
  const { readFileSync } = require("node:fs"), z = require("node:zlib")
  const kb = (n) => (n / 1024).toFixed(1).padStart(6) + " KB"
  for (const file of process.argv.slice(1)) {
    const b = readFileSync(file)
    const [gzip, brotli] = [z.gzipSync(b, { level: 9 }), z.brotliCompressSync(b)]
    console.log(`${file.replace(/.*\//, "").padEnd(12)} ${kb(b.length)} ${kb(gzip.length)} gzip ${kb(brotli.length)} brotli`)
  }
' "$out"/*.wasm
mv "$tmp/whole.wasm" "$out/$core.whole.wasm"
