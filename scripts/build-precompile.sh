#!/bin/sh
# Builds blood/precompile into packages/core/dist/precompile.wasm, and blood/rive_compile, which does the same for .riv files, into rive-compile.wasm.
# They run in Node, so speed matters and size does not.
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
features="--mvp-features --enable-simd --enable-bulk-memory --enable-bulk-memory-opt --enable-nontrapping-float-to-int \
  --enable-sign-ext --enable-mutable-globals"
strip="--strip-debug --strip-producers --strip-target-features"
build() {
  (cd "$tmp" && blood build "$1" --release --target wasm32-unknown-unknown --emit cdylib -o "$tmp/raw.wasm") > "$tmp/log" || { cat "$tmp/log"; exit 1; }
}
size() {
  ls -l "$out/$1" | awk -v name="$1" '{ printf "%s %.1f KB\n", name, $5 / 1024 }'
}
build precompile
wasm-opt $features -O2 $strip -S --print "$tmp/raw.wasm" -o /dev/null > "$tmp/whole.wat"
# Whoever starts it brings the memory, and says with that how much it may take: a file has to fail before a build is killed, or the
# isolate of a server that has 128 MB. 2 GB is more than any file of the corpus needs. Imports come first.
sed '/^ (memory /d; 0,/^ (/s/^ (/ (import "env" "memory" (memory $0 17 32768))\n (/' "$tmp/whole.wat" > "$tmp/open.wat"
grep -q '^ (memory \$0 17)$' "$tmp/whole.wat"
wasm-opt $features --strip-debug "$tmp/open.wat" -o "$out/precompile.wasm"
size precompile.wasm
# This one only runs in builds, so 2 GB are always the most.
printf '#!/bin/sh\ncase "$*" in *.wasm*) set -- "$@" -Wl,--max-memory=2147483648 ;; esac\nexec clang "$@"\n' > "$tmp/cc"
chmod +x "$tmp/cc"
export BLOOD_CC="$tmp/cc"
build rive_compile
wasm-opt $features -O2 $strip "$tmp/raw.wasm" -o "$out/rive-compile.wasm"
size rive-compile.wasm
