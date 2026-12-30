#!/bin/sh
# Builds blood/tiny and blood/reel into one file that learns after it is compiled which parts it has, and makes players of it:
# build-levels.sh DIR NAME=KIND:PART,PART... with KIND `lottie` or `programs` and parts of `dlist.BUILT`, also EXTRA and ACTS.
# The first is the base and becomes DIR/NAME.wasm. Each other one becomes DIR/NAME.patch.wasm, which makes that player of the base. It is no wasm
# file, but hosts compress what is called so.
# packages/tiny/build.ts calls it with packages/tiny/levels.ts. Why and how: docs/decisions/0012-patches.md.
set -eu
out=$(realpath -m "$1"); shift
cd "$(dirname "$0")/.."
here=$PWD
tmp=$(mktemp -d "${TMPDIR:-/tmp}/bloddie.XXXXXX")
[ -n "${BLODDIE_KEEP:-}" ] || trap 'rm -rf "$tmp"' EXIT
cp workspace.blood package.lock "$tmp"
cp -r blood "$tmp/blood"
cp -r scripts/levels/both "$tmp/blood/both"

# Every part is asked for at run time. State machines and the extra operations of programs are parts like those of the rasterizer.
changed() { sed -i.old -E "$1" "$2"; ! cmp -s "$2" "$2.old" || { echo "build-levels.sh: nothing to change in $2" >&2; exit 1; }; rm "$2.old"; }
ask='dlist.built_mask() \& part != 0'
changed "s/^@inline pub fn built\(part: u32\) -> bool \{.*/@inline(never) pub fn built_mask() -> u32 { BUILT }\n@inline(always) pub fn built(part: u32) -> bool { built_mask() \& part != 0 }/" "$tmp/blood/dlist/dlist.blood"
changed 's/^@inline pub fn has\(modules: u32, part: u32\) -> bool \{.*/@inline(always) pub fn has(modules: u32, part: u32) -> bool { modules \& built_mask() \& part != 0 }/' "$tmp/blood/dlist/dlist.blood"
changed 's/^pub const BUILT: u32 = .*/pub const BUILT: u32 = 0/' "$tmp/blood/dlist/dlist.blood"
changed 's/^priv const INTRO: bool = .*/priv const INTRO: bool = false/' "$tmp/blood/reel/stage.blood"
for file in reel/acting reel/stage; do changed 's/states\.BUILT/dlist.built(dlist.ACTS)/g; s/prog\.EXTRA/dlist.built(dlist.EXTRA)/g' "$tmp/blood/$file.blood"; done
for file in states/live states/pointer; do changed 's/prog\.EXTRA/dlist.built(dlist.EXTRA)/g' "$tmp/blood/$file.blood"; done
for file in prog/load prog/play prog/run; do changed 's/(^|[^.[:alnum:]_`])EXTRA\b/\1dlist.built(dlist.EXTRA)/g' "$tmp/blood/$file.blood"; done
changed 's/^priv fn Stage\.acts\(/@inline(always) priv fn Stage.acts(/' "$tmp/blood/reel/stage.blood"
changed 's/^    deps: \[/    deps: [Dep { name: "dlist", caps: [] }, /; /^    test_deps: \[Dep \{ name: "dlist", caps: \[\] \}\]$/d' "$tmp/blood/states/package.blood"
if grep -n 'states\.BUILT\|prog\.EXTRA' "$tmp"/blood/reel/*.blood "$tmp"/blood/states/*.blood | grep -v '_tests\.blood\|///'; then echo "build-levels.sh: these still ask a constant" >&2; exit 1; fi
# scripts/levels/both has the exports of both players. Two packages can't have one name.
for file in tiny/abi tiny/slots reel/abi; do changed 's/^@export\(.*\)$/@inline(always)/' "$tmp/blood/$file.blood"; done
for pkg in tiny reel; do changed '/^    ffi: /d' "$tmp/blood/$pkg/package.blood"; done

(cd "$tmp" && BLOOD_WASM_LD="$here/scripts/levels/ld.sh" BLOOD_CC="$here/scripts/levels/cc.sh" blood build both --release --opt z --symbols \
  --target wasm32-unknown-unknown --emit cdylib -o "$tmp/raw.wasm") > "$tmp/log" 2>&1 || { cat "$tmp/log"; exit 1; }

features="--mvp-features --enable-simd --enable-bulk-memory --enable-bulk-memory-opt --enable-nontrapping-float-to-int \
  --enable-sign-ext --enable-mutable-globals"
strip="--strip-debug --strip-producers --strip-target-features"
# wasm-opt would inline again what scripts/levels/cc.sh has kept apart.
apart=
for name in $(sed -n "s/^apart='\(.*\)'$/\1/p" scripts/levels/cc.sh); do apart="$apart --no-inline=*raster.$name\$*"; done
set -f
wasm-opt $features $apart '--no-inline=*built_mask$*' -O3 --converge --low-memory-unused --reorder-functions-by-name --reorder-locals -g "$tmp/raw.wasm" -S -o "$tmp/top.wat"
levels() { blood run levels.main -- "$@"; }
levels numbers "$tmp/top.wat" > "$tmp/whole.wat"
# What a build can do without `wasm-opt` moving code between functions, or it would no longer be the same in all of them.
tidy="--precompute-propagate --optimize-instructions --dce --remove-unused-brs --remove-unused-names --merge-blocks --vacuum --simplify-locals \
  --coalesce-locals --vacuum --reorder-locals"
mkdir -p "$out"
base= after=-
for it in "$@"; do
  name=${it%%=*} kind=${it#*=}
  levels level "$tmp/top.wat" "${kind#*:}" "${kind%%:*}" > "$tmp/$name.in.wat"
  # The answer goes into everyone who asks, and nothing else moves.
  wasm-opt $features -g "$tmp/$name.in.wat" $apart --one-caller-inline-max-function-size=0 --flexible-inline-max-function-size=0 --inlining \
    $tidy $tidy --remove-unused-module-elements -S -o "$tmp/$name.opt.wat"
  levels settle "$tmp/whole.wat" "$after" "$tmp/$name.opt.wat" > "$tmp/$name.wat"
  wasm-opt $features $strip "$tmp/$name.wat" -o "$tmp/$name.wasm"
  if [ -z "$base" ]; then
    base=$name after=$tmp/$name.wat
    cp "$tmp/$name.wasm" "$out/$name.wasm"
  else
    levels patch "$tmp/$base.wasm" "$tmp/$name.wasm" "$out/$name.patch.wasm"
  fi
  # $BLODDIE_LEVELS: a folder for every player as a whole, with names, for tests and for who measures.
  [ -z "${BLODDIE_LEVELS:-}" ] || { mkdir -p "$BLODDIE_LEVELS"; cp "$tmp/$name.wasm" "$BLODDIE_LEVELS/"; wasm-opt $features -g "$tmp/$name.wat" -o "$BLODDIE_LEVELS/$name.named.wasm"; }
done
