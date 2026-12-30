#!/bin/sh
# Uses the build compiler's default choice and byte writer. The
# recipient checks the program. No player, stills, CSS or raster estimates.
set -eu
out=$(realpath -m "$1")
mkdir -p "$out"
here=$PWD
tmp=$(mktemp -d "${TMPDIR:-/tmp}/translate.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
cp workspace.blood package.lock "$tmp"
cp -r blood "$tmp/"
dir=$tmp/blood/rive_compile
sed -i '/^@export("rc_\(picture\|sheets\|film\)")/,+1d' "$dir/abi.blood"
cat >> "$dir/abi.blood" <<'END'

@export("rc_parts")
pub fn rc_parts(data: [u8]) -> u32 { rive.parts_for(data) }
END
sed -i 's/^priv const TRANSLATOR: bool = false/priv const TRANSLATOR: bool = true/' "$dir/job.blood"
(cd "$tmp" && BLOOD_CC="$here/scripts/cc-wasm.sh" blood build rive_compile --release --opt z --symbols \
  --target wasm32-unknown-unknown --emit cdylib -o "$tmp/raw.wasm")
scripts/split-wasm.sh scripts/riv-modules.txt "$tmp/raw.wasm" "$tmp" core
for part in core riv-text riv-layouts riv-data riv-nested riv-sound riv-watermark; do
  name=$part
  if [ "$part" = core ]; then name=riv; fi
  wasm-opt --mvp-features --enable-simd --enable-bulk-memory --enable-bulk-memory-opt \
    --enable-nontrapping-float-to-int --enable-sign-ext --enable-mutable-globals --enable-reference-types \
    --strip-debug --strip-producers --strip-target-features "$tmp/$part.wasm" -o "$out/$name.wasm"
done
printf '\000\016\005build%s' "$(sha256sum "$tmp/whole.wasm" | cut -c1-8)" >> "$out/riv.wasm"
if grep -Eq '\$(raster\.|reel\.|prog\.Runner\.|states\.Live\.)' "$tmp/whole.wat"; then echo 'player code in translator' >&2; exit 1; fi
node -e 'for(const n of process.argv.slice(1)) console.log(n,require("zlib").gzipSync(require("fs").readFileSync(n),{level:9}).length)' "$out"/riv*.wasm
