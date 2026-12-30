#!/bin/sh
# Stands in for clang in build-wasm.sh, to give Blood what it has no switch for: an optimisation level
# per function. `blood build --opt z` hands every shard over as LLVM IR whose functions all share
# attribute group #0, marked `minsize`. This script
#
#  - moves the functions in `hot` to a group without `minsize`: they get the full -O3, the rest stays small;
#  - lets LLVM decide about inlining outside of them, where Blood would force it;
#  - turns checks that fail into a bare trap. They still trap, but no longer say where: use a plain
#    `blood build --symbols` to find out;
#  - moves what a push does when its Vec is full, a dozen instructions at every push, to one function;
#  - drops what every export does to let a native host catch a trap, which a page cannot, and to close
#    arenas, which the engine does not open; and what every `defer` does to hold off the cancellation of a
#    task, since there are no tasks. Some 80 instructions per export;
#  - emits bitcode, so that the linker optimises across shards.
#
# To revise `hot`, profile a named build in node (`--cpu-prof`) and list what shows up on top. Blood caches
# objects by the content of this file, so edits take effect at once.
set -eu

hot='raster\.(scan_row|step_row|start_scan|load_path|walk|snap|near|add_[a-z_]*|coverage|run_of_[0-9a-f]*'
hot="$hot"'|(mask|over|keep|fill|scale|shade|gradient|bitmap|overlay|multiply|unpremultiply|premultiply|matrix)_rows?|mix_row|pack|put_8|put_last|last_8|sample_8'
hot="$hot"'|mix|mix_f|mix_path|build_ramp|premultiply|unit_byte|clear_area|clear_start|mul_halves|pack_color|finite_unit|paint_span|over_solid|[a-z]*_px'
hot="$hot"'|fill_cov|load_[a-z]*|(tint|smooth|resample|lerp|alpha)_rows?|look_up)\$'
hot="$hot"'|eval\.(measure|append_run|contour)\$|tiny\.points\$|std\.f32\.(min|max)\$'
# scripts/levels/cc.sh adds those that ask which parts a build has: they have to go into every caller.
hot="$hot${BLODDIE_ASKERS:+|$BLODDIE_ASKERS}"

ir=
for arg in "$@"; do
  case $arg in *.ll) ir=$arg ;; esac
done
[ -n "$ir" ] || exec clang "$@"

# Not with -v: gawk takes the backslashes out of that, and then no name fits.
hot=$hot awk '
  BEGIN { hot = ENVIRON["hot"] }
  /^declare .*@llvm\.trap\(\)/ { declared = 1 }
  /^attributes #0 = / { group = $0 }
  /^define / {
    name = $0
    sub(/\(.*/, "", name)
    if (name ~ hot) {
      # Only the linked reader: keep its closures with their callers instead of rooting them in the core.
      if (name ~ /(tiny\.with_stage|rig\.with_rig)\$/) sub(/noinline/, "alwaysinline")
      if (sub(/ #0 /, " #900 ")) used = 1
    } else {
      gsub(/ (alwaysinline|inlinehint)/, "")
    }
  }
  # No frame to jump back to after a trap, no arena to close, no cancellation to hold off.
  /^  call void @__blood_export_(enter|leave)\(/ || /^  store volatile i64 0, ptr %cs_save/ { next }
  /^  %(has_arena|cs[sr]_ext[a-z_]*|uw[be]_ext_[0-9]+) = icmp ne / { sub(/icmp .*/, "icmp ne i1 false, false") }
  # The block of a full push, up to its branch. Anything but the expected eleven lines stays as it is.
  /^bp_alloc_[0-9]+:/ { label = $0; n = 0; next }
  label != "" {
    line[++n] = $0
    if ($0 !~ /^  br /) next
    if (n == 11 && line[3] ~ /@blood\$std\.rt\.buf_grow_val\$/ && line[8] ~ /^  store ptr /) {
      split(line[3], part, /i64 /)
      size = part[6]; sub(/,.*/, "", size)
      vec = line[8]; sub(/.*, ptr /, "", vec); sub(/,.*/, "", vec)
      moved = line[6]; sub(/ = .*/, "", moved)
      grow = line[3]; sub(/.*fastcc [{] i64, i64 [}] /, "", grow); sub(/\(.*/, "", grow)
      print label "\n" moved " = call ptr @bloddie_grow(ptr " vec ", i64 " size ")\n" line[n]
    } else {
      print label
      for (i = 1; i <= n; i++) { gsub(/inttoptr \(i32 [0-9]+ to ptr\)/, "null", line[i]); print line[i] }
    }
    label = ""
    next
  }
  /^  call void @__blood_(rt_trap|trap_[a-z_]*)\(/ { $0 = "  call void @llvm.trap() #1"; traps = 1 }
  # Where an allocation came from, only ever read by a trap message.
  { gsub(/inttoptr \(i32 [0-9]+ to ptr\)/, "null"); print }
  END {
    if (used) { sub(/#0/, "#900", group); sub(/ minsize /, " ", group); print group }
    if (grow != "") {
      print "define linkonce_odr hidden ptr @bloddie_grow(ptr %vec, i64 %size) noinline minsize optsize nounwind {"
      print "  %len_at = getelementptr i8, ptr %vec, i32 8"
      print "  %cap_at = getelementptr i8, ptr %vec, i32 16"
      print "  %data = load ptr, ptr %vec"
      print "  %from = ptrtoint ptr %data to i64"
      print "  %len = load i64, ptr %len_at"
      print "  %cap = load i64, ptr %cap_at"
      print "  %new = call fastcc { i64, i64 } " grow "(i64 %from, i64 %len, i64 %cap, i64 %size, i64 0)"
      print "  %to = extractvalue { i64, i64 } %new, 0"
      print "  %room = extractvalue { i64, i64 } %new, 1"
      print "  store i64 %to, ptr %vec"
      print "  store i64 %room, ptr %cap_at"
      print "  %moved = inttoptr i64 %to to ptr"
      print "  ret ptr %moved"
      print "}"
    }
    if (traps && !declared) print "declare void @llvm.trap() cold noreturn nounwind"
  }
' "$ir" > "$ir.edited"
mv "$ir.edited" "$ir"

# `minsize` keeps the rest small under -O3 too. Unrolled loops cost 1 KB and gained nothing.
for arg in "$@"; do
  shift
  [ "$arg" = -Oz ] && arg=-O3
  set -- "$@" "$arg"
done
exec clang -fno-unroll-loops -flto "$@"
