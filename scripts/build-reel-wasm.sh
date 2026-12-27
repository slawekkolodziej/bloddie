#!/bin/sh
# Builds blood/reel into FILE with some parts of the rasterizer, as build-tiny-wasm.sh does blood/tiny:
# build-reel-wasm.sh FILE [sheet] [live] [acts] [core] [PART...]. With `sheet` the browser draws, and nothing here does. With `live` it takes .riv
# files and translates them itself, and with `acts` it has state machines. Then there are more files next to it, such as FILE-text.wasm
# for those that have texts: see riv-modules.txt.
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
extra=true
if [ "${1:-}" = core ]; then extra=false; shift; fi
for part in "$@"; do built="$built | $part"; done
cp workspace.blood package.lock "$tmp"
cp -r blood "$tmp/blood"
sed -i.old "s/^pub const EXTRA: bool = .*/pub const EXTRA: bool = $extra/" "$tmp/blood/prog/core.blood"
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

/// As `tn_load`, but answers what is missing if it needs parts that are not among those that are `there`: see `rive.parts_for`.
@export("tn_open")
pub fn tn_open(data: [u8], there: u32) -> u64 {
    let missing = if there == 15 { 0 } else { rive.parts_for(data) & (there ^ 15) }
    if missing != 0 { missing.to_u64() } else { tn_load(data) }
}

/// Which images its program shows, and where in the file they are: a number, a place and a length for each. Answers how many there are.
@export("tn_album")
pub fn tn_album(h: u64, data: [u8], mut out: [u32]) -> i32 {
    with_stage(h) { mut s =>
        let used = prog.images_of(s.program)
        if used.is_empty() { return 0 }
        let f = rive.read(data) catch { _ => return BAD_ARGUMENT }
        for k in 0..used.len() {
            if used[k].to_u64() >= f.assets.len() { return BAD_ARGUMENT }
            let a = f.assets[used[k]]
            if k * 3 + 2 < out.len() { out[k * 3] = used[k]; out[k * 3 + 1] = a.at; out[k * 3 + 2] = a.len }
        }
        used.len().to_i32()
    }
}
END
fi
sed -i.old "s/^pub const BUILT: u32 = .*/pub const BUILT: u32 = $built/" "$tmp/blood/dlist/dlist.blood"
grep -qxF "pub const BUILT: u32 = $built" "$tmp/blood/dlist/dlist.blood"
sed -i.old "s/^pub const BUILT: bool = .*/pub const BUILT: bool = $acts/" "$tmp/blood/states/table.blood"
sed -i.old "s/^pub const SHEET: bool = .*/pub const SHEET: bool = $sheet/" "$tmp/blood/prog/sheet.blood"
(cd "$tmp" && BLOOD_CC="$here/scripts/cc-wasm.sh" blood build reel --release --opt z --symbols \
  --target wasm32-unknown-unknown --emit cdylib -o "$tmp/raw.wasm") > "$tmp/log" || { cat "$tmp/log"; exit 1; }
features="--mvp-features --enable-simd --enable-bulk-memory --enable-bulk-memory-opt --enable-nontrapping-float-to-int \
  --enable-sign-ext --enable-mutable-globals"
strip="--strip-debug --strip-producers --strip-target-features"
if [ $live ]; then
  scripts/split-wasm.sh scripts/riv-modules.txt "$tmp/raw.wasm" "$tmp" core
  wasm-opt $features --enable-reference-types $strip "$tmp/core.wasm" -o "$out"
  for part in text layouts data nested; do wasm-opt $features --enable-reference-types $strip "$tmp/riv-$part.wasm" -o "${out%.wasm}-$part.wasm"; done
  printf '\000\016\005build%s' "$(sha256sum "$tmp/whole.wasm" | cut -c1-8)" >> "$out"
else
  wasm-opt $features -O3 --converge --low-memory-unused --reorder-functions-by-name --reorder-locals $strip "$tmp/raw.wasm" -o "$out"
fi
