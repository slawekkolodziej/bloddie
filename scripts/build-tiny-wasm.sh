#!/bin/sh
# Builds blood/tiny into FILE with some parts of the rasterizer, as build-wasm.sh does the engine:
# build-tiny-wasm.sh FILE [PART...], with names from `dlist.BUILT`. packages/tiny/build.ts calls it for each build of parts.ts.
set -eu
out=$(realpath -m "$1"); shift
cd "$(dirname "$0")/.."
here=$PWD
tmp=$(mktemp -d "${TMPDIR:-/tmp}/bloddie.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
built=0
for part in "$@"; do built="$built | $part"; done
cp workspace.blood package.lock "$tmp"
cp -r blood "$tmp/blood"
case " $* " in *" SLOTS "*) ;; *) rm "$tmp/blood/tiny/slots.blood" ;; esac
sed -i.old "s/^pub const BUILT: u32 = .*/pub const BUILT: u32 = $built/" "$tmp/blood/dlist/dlist.blood"
grep -qxF "pub const BUILT: u32 = $built" "$tmp/blood/dlist/dlist.blood"
(cd "$tmp" && BLOOD_CC="$here/scripts/cc-wasm.sh" blood build tiny --release --opt z --symbols \
  --target wasm32-unknown-unknown --emit cdylib -o "$tmp/raw.wasm") > "$tmp/log" || { cat "$tmp/log"; exit 1; }
wasm-opt --mvp-features --enable-simd --enable-bulk-memory --enable-bulk-memory-opt --enable-nontrapping-float-to-int \
  --enable-sign-ext --enable-mutable-globals -O3 --converge --low-memory-unused --reorder-functions-by-name --reorder-locals \
  --strip-debug --strip-producers --strip-target-features "$tmp/raw.wasm" -o "$out"
