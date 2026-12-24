#!/bin/sh
# Stands in for clang in build-wasm.sh, to give Blood what it has no switch for: an optimisation level
# per function. `blood build --opt z` hands every shard over as LLVM IR whose functions all share
# attribute group #0, marked `minsize`. This script
#
#  - moves the functions in `hot` to a group without `minsize`: they get the full -O3, the rest stays small;
#  - lets LLVM decide about inlining outside of them, where Blood would force it;
#  - turns checks that fail into a bare trap. They still trap, but no longer say where: use a plain
#    `blood build --symbols` to find out;
#  - emits bitcode, so that the linker optimises across shards.
#
# To revise `hot`, profile a named build in node (`--cpu-prof`) and list what shows up on top. Blood caches
# objects by the content of this file, so edits take effect at once.
set -eu

hot='raster\.(step_row|start_scan|add_[a-z_]*|cover_row|cover_span|coverage|bitmap_row|run_of_[0-9a-f]*'
hot="$hot"'|(mask|over|keep|merge|clear|fill|clip|scale|shade|matte|linear|radial|unpremultiply)_rows?'
hot="$hot"'|draw_into|unit_byte|clear_area|pack_color|finite_unit|paint_span|over_solid|[a-z]*_px'
hot="$hot"'|fill_(solid|cov|margins)|mask_cov|blur_[a-z]*|box_pass|load_[a-z]*|store_turned)\$'
hot="$hot"'|eval\.(measure|append_run|contour)\$|std\.f32\.(min|max)\$'

ir=
for arg in "$@"; do
  case $arg in *.ll) ir=$arg ;; esac
done
[ -n "$ir" ] || exec clang "$@"

awk -v hot="$hot" '
  /^declare .*@llvm\.trap\(\)/ { declared = 1 }
  /^attributes #0 = / { group = $0 }
  /^define / {
    name = $0
    sub(/\(.*/, "", name)
    if (name ~ hot) {
      if (sub(/ #0 /, " #900 ")) used = 1
    } else {
      gsub(/ (alwaysinline|inlinehint)/, "")
    }
  }
  /^  call void @__blood_trap_[a-z_]*_id\(/ { $0 = "  call void @llvm.trap() #1"; traps = 1 }
  # Where an allocation came from, only ever read by a trap message.
  { gsub(/inttoptr \(i32 [0-9]+ to ptr\)/, "null"); print }
  END {
    if (used) { sub(/#0/, "#900", group); sub(/ minsize /, " ", group); print group }
    if (traps && !declared) print "declare void @llvm.trap() cold noreturn nounwind"
  }
' "$ir" > "$ir.edited"
mv "$ir.edited" "$ir"

# `minsize` keeps the rest small under -O3 too.
for arg in "$@"; do
  shift
  [ "$arg" = -Oz ] && arg=-O3
  set -- "$@" "$arg"
done
exec clang -flto "$@"
