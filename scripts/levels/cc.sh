#!/bin/sh
# Stands in for cc-wasm.sh in build-levels.sh, whose build does not know its parts when it is compiled: `dlist.built_mask` answers them, and nothing
# may be made of what it answers. So it reads the answer from memory in a way that the compiler has to leave alone, and callers are told that it reads
# nothing, so that each asks once. blood/levels writes the answer in its place.
set -eu
here=$(dirname "$0")
# These functions of the rasterizer ask, and are large. As functions of their own they keep what they call the same in every build, so a patch has
# them alone. build-levels.sh reads this line for wasm-opt. `shade_of_row` asks too, but runs for every row: apart it cost 1 to 2% of a frame.
apart='replay fill fill_rows load_paint composite run_fx open_layer scope_of narrow mark_ops mix_paint draw_parts Renderer.render blend_row shade_row'
names=$(echo "$apart" | sed 's/\./\\./g; s/ /|/g')
for arg in "$@"; do
  case $arg in *.ll)
    awk -v apart="raster\\\\.($names)\\\\$" '
      /^define / { name = $0; sub(/\(.*/, "", name) }
      /^define .*built_mask/ { sub(/ #[0-9]+ \{$/, " #901 {"); asks = 1; found = 1 }
      /^define / && name ~ apart { gsub(/ (alwaysinline|inlinehint)/, ""); if ($0 !~ / noinline/) sub(/ \{$/, " noinline {") }
      asks && /^  ret i32 / { print "  %answer = load volatile i32, ptr inttoptr (i32 1016 to ptr), align 4"; print "  ret i32 %answer"; next }
      asks && /^}/ { asks = 0 }
      { print }
      END { if (found) print "attributes #901 = { noinline nounwind willreturn memory(none) }" }
    ' "$arg" > "$arg.late"
    mv "$arg.late" "$arg" ;;
  esac
done
BLODDIE_ASKERS='(dlist\.(built|has)|reel\.Stage\.acts)\$' exec "$here/../cc-wasm.sh" "$@"
