#!/bin/sh
# Builds blood/engine into packages/player/dist: engine.wasm, the core every page loads, and one file for
# each module in modules.txt. Prints their sizes. engine.whole.wasm has everything in one file and keeps the
# function names. It is not shipped: it is for profilers, and for the tests to compare the parts with.
set -eu
cd "$(dirname "$0")/.."
rules=scripts/modules.txt
out=packages/player/dist
scripts/modules.sh
tmp=$(mktemp -d "${TMPDIR:-/tmp}/bloddie.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$out"

# In a workspace of its own, without what only .riv files have.
cp workspace.blood package.lock "$tmp"
cp -r blood "$tmp/blood"
sed -i.old 's/^pub const BUILT: u32 = .*/pub const BUILT: u32 = 0xFFFF_FFFF ^ MESH/' "$tmp/blood/dlist/dlist.blood"
grep -qxF 'pub const BUILT: u32 = 0xFFFF_FFFF ^ MESH' "$tmp/blood/dlist/dlist.blood"
here=$PWD
(cd "$tmp" && BLOOD_CC="$here/scripts/cc-wasm.sh" blood build engine --release --opt z --symbols \
  --target wasm32-unknown-unknown --emit cdylib -o "$tmp/raw.wasm") > "$tmp/log" || { cat "$tmp/log"; exit 1; }

# MVP first: wasm-opt would otherwise use proposals that browsers do not have.
features="--mvp-features --enable-simd --enable-bulk-memory --enable-bulk-memory-opt \
  --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals"
# Entries of modules have to stay functions. Nothing lives below address 1024, so offsets may fold into
# loads and stores. Similar functions next to each other compress better.
entries=$(awk '/^[a-z]/ && $1 != "core" { for (i = 3; i <= NF; i++) print "--no-inline=*" $i "$*" }' $rules)
set -f
wasm-opt $features $entries --no-inline=*expr_expr* -O3 --converge --low-memory-unused --reorder-functions-by-name --reorder-locals \
  -g "$tmp/raw.wasm" -o "$tmp/whole.wasm"
set +f

wasm-opt $features -S --print "$tmp/whole.wasm" -o /dev/null > "$tmp/whole.wat"
blood run split.main -- $rules "$tmp/whole.wat" > "$tmp/manifest"
# The core carries the name of its build in a section, and its modules import from a namespace of that name.
build=$(sha256sum "$tmp/whole.wasm" | cut -c1-8)
# Without -g it gives short names to what the modules import from the core.
wasm-split $features --multi-split "$tmp/whole.wasm" --no-placeholders --manifest "$tmp/manifest" \
  --import-namespace "$build" --out-prefix "$tmp/" -o "$tmp/engine.wasm"

# wasm-split has added a second table, for the entries of the modules.
features="$features --enable-reference-types"
# Texts that only a module reads go into it.
text_of() { wasm-opt $features -S --print "$1" -o /dev/null; }
text_of "$tmp/engine.wasm" > "$tmp/engine.wat"
for part in $(awk '/^[a-z]/ { name = $1 } /^>/ { print name }' $rules | sort -u) core; do
  file=$tmp/$part.wasm
  [ $part != core ] || file=$tmp/engine.wasm
  text_of "$file" > "$tmp/part.wat"
  blood run split.main -- $rules texts "$tmp/engine.wat" "$tmp/part.wat" $part > "$tmp/moved.wat"
  # More than 768 MB is never right, and an iPhone could not give it: see "Limits" in docs/architecture.md.
  sed -i 's/^ (memory \(.*\) \([0-9]*\))$/ (memory \1 \2 12288)/' "$tmp/moved.wat"
  wasm-opt $features "$tmp/moved.wat" -o "$file"
done

# riv.wasm is from packages/rive.
find "$out" -maxdepth 1 -name '*.wasm' ! -name riv.wasm -delete
for part in engine $(awk '/^[a-z]/ && $1 != "core" { print $1 }' $rules); do
  # Worth 0.5 KB in the interpreter, which has no loops over pixels, and nothing in the others.
  [ $part != expr ] || wasm-opt $features --flatten --rereloop -Oz -Oz --low-memory-unused --reorder-locals \
    "$tmp/$part.wasm" -o "$tmp/$part.wasm"
  wasm-opt $features --strip-debug --strip-producers --strip-target-features "$tmp/$part.wasm" -o "$out/$part.wasm"
done
printf '\000\016\005build%s' "$build" >> "$out/engine.wasm"
node -e '
  const { readFileSync } = require("node:fs"), z = require("node:zlib")
  const kb = (n) => (n / 1024).toFixed(1).padStart(6) + " KB"
  for (const file of process.argv.slice(1)) {
    const b = readFileSync(file)
    const [gzip, brotli] = [z.gzipSync(b, { level: 9 }), z.brotliCompressSync(b)]
    console.log(`${file.replace(/.*\//, "").padEnd(12)} ${kb(b.length)} ${kb(gzip.length)} gzip ${kb(brotli.length)} brotli`)
  }
' "$out"/*.wasm
mv "$tmp/whole.wasm" "$out/engine.whole.wasm"
