#!/bin/sh
# Builds blood/precompile into packages/core/dist/precompile.wasm, and blood/rive_compile, which does the same for .riv files, into rive-compile.wasm.
# Both run in Node and in Workers.
set -eu
cd "$(dirname "$0")/.."
out=packages/core/dist
mkdir -p "$out"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/bloddie.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
# A workspace of its own, in which strokes stay lines; see `dlist.PENS`.
cp workspace.blood package.lock "$tmp"
cp -r blood "$tmp/blood"
sed -i.old 's/^pub const PENS: bool = false/pub const PENS: bool = true/' "$tmp/blood/dlist/dlist.blood"
grep -q '^pub const PENS: bool = true' "$tmp/blood/dlist/dlist.blood"
# With the progress import, Blood also exports the players' entry points. Leave them out
# of this workspace so the linker can drop playback code that the compilers never call.
sed -i.old '/^@export(/d' "$tmp/blood/engine/abi.blood" "$tmp/blood/tiny/abi.blood" "$tmp/blood/tiny/slots.blood" "$tmp/blood/rig/"*.blood
features="--mvp-features --enable-simd --enable-bulk-memory --enable-bulk-memory-opt --enable-nontrapping-float-to-int \
  --enable-sign-ext --enable-mutable-globals"
strip="--strip-debug --strip-producers --strip-target-features"
compiler() {
  name=$1
  file=$2.wasm
  opt=$3
  shift 3
  # Only wasm imports env.progress. Native tests link with the quiet layer.
  sed -i.old 's/ffi: Ffi {/ffi: Ffi { common: Link { ld_flags: ["--allow-undefined"] },/' "$tmp/blood/$name/package.blood"
  (cd "$tmp" && blood build "$name" --release "$@" --target wasm32-unknown-unknown --emit cdylib -o "$tmp/raw.wasm") > "$tmp/log" || { cat "$tmp/log"; exit 1; }
  wasm-opt $features "$opt" $strip -S --print "$tmp/raw.wasm" -o /dev/null > "$tmp/whole.wat"
  if grep -E '^ \(export "(bl_|tn_|rg_)' "$tmp/whole.wat"; then
    echo "$file exports player functions" >&2
    exit 1
  fi
  # The host brings the memory so it can set a lower limit on Workers.
  sed '/^ (memory /d; 0,/^ (/s/^ (/ (import "env" "memory" (memory $0 17 32768))\n (/' "$tmp/whole.wat" > "$tmp/open.wat"
  grep -q '^ (memory \$0 17)$' "$tmp/whole.wat"
  wasm-opt $features --strip-debug "$tmp/open.wat" -o "$out/$file"
  ls -l "$out/$file" | awk -v name="$file" '{ printf "%s %.1f KB\n", name, $5 / 1024 }'
}
compiler precompile precompile -O2
compiler rive_compile rive-compile -Os --opt s
