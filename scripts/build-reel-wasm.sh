#!/bin/sh
# Builds blood/reel into FILE with some parts of the rasterizer, as build-tiny-wasm.sh does blood/tiny:
# build-reel-wasm.sh FILE [sheet] [live] [acts] [PART...]. With `sheet` the browser draws, and nothing here does. With `live` it takes .riv
# files and translates them itself, and with `acts` it has state machines.
set -eu
out=$(realpath -m "$1"); shift
cd "$(dirname "$0")/.."
here=$PWD
tmp=$(mktemp -d "${TMPDIR:-/tmp}/bloddie.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
built=0
sheet=false
if [ "${1:-}" = sheet ]; then sheet=true; shift; set -- "$@" LINES RAMPS; fi
live=
if [ "${1:-}" = live ]; then live=1; shift; fi
acts=false
if [ "${1:-}" = acts ]; then acts=true; shift; fi
for part in "$@"; do built="$built | $part"; done
cp workspace.blood package.lock "$tmp"
cp -r blood "$tmp/blood"
if [ $live ]; then
  sed -i.old 's/move opened(data)/move rive.program(data)/' "$tmp/blood/reel/stage.blood"
  grep -q 'rive.program' "$tmp/blood/reel/stage.blood"
  sed -i.old 's/deps: \[/deps: [Dep { name: "rive", caps: [] }, /' "$tmp/blood/reel/package.blood"
  # For the message, if `tn_load` has nothing or left something out.
  cat >> "$tmp/blood/reel/abi.blood" <<'END'

@export("tn_why")
pub fn tn_why(data: [u8], mut out: [u8]) -> i32 {
    let why = rive.why(data)
    let bytes = std.bytes.of_str(why)
    let n = std.num.min(bytes.len(), out.len())
    for i in 0..n { out[i] = bytes[i] }
    n.to_i32()
}
END
fi
sed -i.old "s/^pub const BUILT: u32 = .*/pub const BUILT: u32 = $built/" "$tmp/blood/dlist/dlist.blood"
grep -qxF "pub const BUILT: u32 = $built" "$tmp/blood/dlist/dlist.blood"
sed -i.old "s/^pub const BUILT: bool = .*/pub const BUILT: bool = $acts/" "$tmp/blood/states/table.blood"
sed -i.old "s/^pub const SHEET: bool = .*/pub const SHEET: bool = $sheet/" "$tmp/blood/prog/sheet.blood"
(cd "$tmp" && BLOOD_CC="$here/scripts/cc-wasm.sh" blood build reel --release --opt z --symbols \
  --target wasm32-unknown-unknown --emit cdylib -o "$tmp/raw.wasm") > "$tmp/log" || { cat "$tmp/log"; exit 1; }
wasm-opt --mvp-features --enable-simd --enable-bulk-memory --enable-bulk-memory-opt --enable-nontrapping-float-to-int \
  --enable-sign-ext --enable-mutable-globals -O3 --converge --low-memory-unused --reorder-functions-by-name --reorder-locals \
  --strip-debug --strip-producers --strip-target-features "$tmp/raw.wasm" -o "$out"
