#!/bin/sh
# Cuts a wasm file into a core and modules that the browser gets on demand: split-wasm.sh RULES RAW DIR CORE.
# RULES is a list like modules.txt. Into DIR go CORE.wasm, a file for each module, and whole.wasm with everything.
# CORE.wasm still needs the section `build` with the first 8 letters of the checksum of whole.wasm, after its last wasm-opt.
set -eu
rules=$1 raw=$2 tmp=$3 core=$4

# MVP first: wasm-opt would otherwise use proposals that browsers do not have.
features="--mvp-features --enable-simd --enable-bulk-memory --enable-bulk-memory-opt \
  --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals"
# Entries of modules have to stay functions. Nothing lives below address 1024, so offsets may fold into
# loads and stores. Similar functions next to each other compress better.
entries=$(awk '/^[a-z]/ { for (i = 3; i <= NF; i++) print "--no-inline=*" $i "$*" }' $rules)
set -f
wasm-opt $features $entries --no-inline=*expr_expr* -O3 --converge --low-memory-unused --reorder-functions-by-name --reorder-locals \
  -g "$raw" -o "$tmp/whole.wasm"
set +f

wasm-opt $features -S --print "$tmp/whole.wasm" -o /dev/null > "$tmp/whole.wat"
blood run split.main -- $rules "$tmp/whole.wat" > "$tmp/manifest"
# The core carries the name of its build in a section, and its modules import from a namespace of that name.
build=$(sha256sum "$tmp/whole.wasm" | cut -c1-8)
# Without -g it gives short names to what the modules import from the core.
wasm-split $features --multi-split "$tmp/whole.wasm" --no-placeholders --manifest "$tmp/manifest" \
  --import-namespace "$build" --out-prefix "$tmp/" -o "$tmp/$core.wasm"

# wasm-split has added a second table, for the entries of the modules.
features="$features --enable-reference-types"
# Texts and data segments that only a module reads go into it.
text_of() { wasm-opt $features -S --print "$1" -o /dev/null; }
text_of "$tmp/$core.wasm" > "$tmp/$core.wat"
mkdir -p "$tmp/moved"
blood run split.main -- $rules move "$tmp/whole.wat" "$tmp/manifest" "$tmp/$core.wat" "$tmp/moved"
# More than 768 MB is never right, and an iPhone could not give it: see "Limits" in docs/architecture.md.
sed -i 's/^ (memory \(.*\) \([0-9]*\))$/ (memory \1 \2 12288)/' "$tmp/moved/core.wat"
wasm-opt $features "$tmp/moved/core.wat" -o "$tmp/$core.wasm"
for seg in "$tmp/moved"/*.seg; do
  [ -e "$seg" ] || continue
  part=$(basename "$seg" .seg)
  file=$tmp/$part.wasm
  text_of "$file" > "$tmp/part.wat"
  # Insert moved data segments before the final closing parenthesis of the module.
  awk 'FNR==NR { segs = segs $0 "\n"; next } { lines[FNR] = $0 } END { for (i = 1; i < FNR; i++) print lines[i]; sub(/\)[[:space:]]*$/, "", lines[FNR]); print lines[FNR]; printf "%s)\n", segs }' "$seg" "$tmp/part.wat" > "$tmp/with.wat"
  wasm-opt $features "$tmp/with.wat" -o "$file"
done
