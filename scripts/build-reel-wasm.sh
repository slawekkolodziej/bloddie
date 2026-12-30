#!/bin/sh
# Builds blood/reel into FILE with some parts of the rasterizer, as build-tiny-wasm.sh does blood/tiny:
# build-reel-wasm.sh FILE [sheet] [acts] [core] [PART...]. With `sheet` the browser draws.
# With `acts` it has state machines. Raw files go through build-translator.sh first.
set -eu
out=$(realpath -m "$1"); shift
cd "$(dirname "$0")/.."
here=$PWD
tmp=$(mktemp -d "${TMPDIR:-/tmp}/bloddie.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
built=0
sheet=false
if [ "${1:-}" = sheet ]; then sheet=true; shift; set -- "$@" LINES RAMPS; fi
acts=false
if [ "${1:-}" = acts ]; then acts=true; shift; set -- "$@" ACTS; fi
intro=false
if [ "${1:-}" = watermark ]; then intro=true; shift; fi
extra=true
if [ "${1:-}" = core ]; then extra=false; shift; fi
for part in "$@"; do built="$built | $part"; done
cp workspace.blood package.lock "$tmp"
cp -r blood "$tmp/blood"
sed -i.old "s/^priv const INTRO: bool = .*/priv const INTRO: bool = $intro/" "$tmp/blood/reel/stage.blood"
sed -i.old "s/^pub const EXTRA: bool = .*/pub const EXTRA: bool = $extra/" "$tmp/blood/prog/core.blood"
sed -i.old "s/^pub const BUILT: u32 = .*/pub const BUILT: u32 = $built/" "$tmp/blood/dlist/dlist.blood"
grep -qxF "pub const BUILT: u32 = $built" "$tmp/blood/dlist/dlist.blood"
sed -i.old "s/^pub const BUILT: bool = .*/pub const BUILT: bool = $acts/" "$tmp/blood/states/table.blood"
sed -i.old "s/^pub const SHEET: bool = .*/pub const SHEET: bool = $sheet/" "$tmp/blood/prog/sheet.blood"
(cd "$tmp" && BLOOD_CC="$here/scripts/cc-wasm.sh" blood build reel --release --opt z --symbols \
  --target wasm32-unknown-unknown --emit cdylib -o "$tmp/raw.wasm") > "$tmp/log" || { cat "$tmp/log"; exit 1; }
features="--mvp-features --enable-simd --enable-bulk-memory --enable-bulk-memory-opt --enable-nontrapping-float-to-int \
  --enable-sign-ext --enable-mutable-globals"
strip="--strip-debug --strip-producers --strip-target-features"
wasm-opt $features -O3 --converge --low-memory-unused --reorder-functions-by-name --reorder-locals $strip "$tmp/raw.wasm" -o "$out"
