#!/bin/bash
# Run from the root after pnpm build and pnpm build:plugins. All variants use private source trees.
set -eu
mkdir -p .one
[ -e .one/.gitignore ] || echo "*" > .one/.gitignore
export TMPDIR=$PWD/.one
base=packages/core/dist/levels/base.wasm
patch() { blood run levels.main -- patch "$1" "$2" "$3"; }
patch "$base" packages/player/dist/engine.wasm .one/patch
patch packages/core/dist/compiled/shapes.wasm packages/player/dist/engine.wasm .one/finished
for name in eval match joint; do
  dir=$(mktemp -d "$TMPDIR/$name.XXXXXX")
  trap 'rm -rf "$dir"' EXIT
  cp -r scripts blood workspace.blood package.lock "$dir/"
  mkdir -p "$dir/packages/player/src/worker"
  case $name in
  eval)
    sed -i '/^exec clang -f/i awk -v mode="$SIDE" -f "$(dirname "$0")/one-core/bridge.awk" "$ir" > "$ir.new"; mv "$ir.new" "$ir"' "$dir/scripts/cc-wasm.sh"
    sed -i -E 's/ raster\.[^ ]+//g' "$dir/scripts/modules.txt"
    SIDE=source "$dir/scripts/build-wasm.sh"
    cp "$dir/packages/player/dist/engine.wasm" .one/eval.wasm
    # An empty stage with a borrowed list skips film evaluation.
    sed -i 's/^    frame(mut p, t, view, width, height)/    if p.tape.len() > 0 { frame(mut p, t, view, width, height) }/' "$dir/blood/tiny/player.blood"
    SIDE=sink "$dir/scripts/build-tiny-wasm.sh" .one/sink.wasm PIXELS ;;
  match)
    sed -i 's|scripts/cc-wasm.sh|scripts/levels/cc.sh|' "$dir/scripts/build-wasm.sh"
    apart=$(sed -n "s/^apart='\(.*\)'$/\1/p" "$dir/scripts/levels/cc.sh")
    for fn in $apart; do sed -i "s/ -O3 / '--no-inline=*raster.$fn\$*' -O3 /" "$dir/scripts/split-wasm.sh"; done
    "$dir/scripts/build-wasm.sh"
    cp "$dir/packages/player/dist/engine.wasm" .one/match.wasm
    patch "$base" .one/match.wasm .one/matched ;;
  joint)
    # Link the same two players as 0012 plus engine. Drop engine exports for the base.
    pushd "$dir" >/dev/null
    sed 's/namespace both/namespace engine/' scripts/levels/both/both.blood > blood/engine/compiled.blood
    sed -i '/deps: \[/a\        Dep { name: "tiny", caps: [] }\n        Dep { name: "reel", caps: [] }' blood/engine/package.blood
    sed -i 's/"bl_\*"/"bl_*", "tn_*", "rl_*"/' blood/engine/package.blood
    sed -i '/match name {/a\        "ENGINE" => 0xFFFF_FFFF ^ dlist.MESH ^ dlist.SOFT,' blood/levels/levels.blood
    sed -i 's/blood build both/blood build engine/; s/levels level "$tmp\/top/levels level "$tmp\/small/; /levels level /i\  prefix=bl_; if [ "$name" != joint ]; then prefix=tn_; fi\n  sed "/^ (export \\"$prefix/d" "$tmp/top.wat" > "$tmp/small.wat"' scripts/build-levels.sh
    BLODDIE_LEVELS=$TMPDIR scripts/build-levels.sh "$TMPDIR" joint=lottie:PIXELS combined=lottie:ENGINE
    popd >/dev/null ;;
  esac
  rm -rf "$dir"
  trap - EXIT
done
