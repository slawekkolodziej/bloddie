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
# A build that takes all of the memory is killed, so the compiler has to fail before: 2 GB is more than any file of the corpus needs.
printf '#!/bin/sh\ncase "$*" in *.wasm*) set -- "$@" -Wl,--max-memory=2147483648 ;; esac\nexec clang "$@"\n' > "$tmp/cc"
chmod +x "$tmp/cc"
for name in precompile rive_compile; do
  file=$(echo $name | tr _ -).wasm
  (cd "$tmp" && BLOOD_CC="$tmp/cc" blood build $name --release --target wasm32-unknown-unknown --emit cdylib -o "$tmp/raw.wasm") > "$tmp/log" || { cat "$tmp/log"; exit 1; }
  wasm-opt --mvp-features --enable-simd --enable-bulk-memory --enable-bulk-memory-opt --enable-nontrapping-float-to-int \
    --enable-sign-ext --enable-mutable-globals -O2 --strip-debug --strip-producers --strip-target-features "$tmp/raw.wasm" -o "$out/$file"
  ls -l "$out/$file" | awk -v name="$file" '{ printf "%s %.1f KB\n", name, $5 / 1024 }'
done
