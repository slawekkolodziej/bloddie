# Sourced by build-wasm.sh in the temporary Blood workspace. Unifies compiled Lottie (`tiny`),
# compiled Rive (`reel`), raw Lottie (`engine`), and dotLottie state machines (`rig`) into ONE
# `engine.wasm` base + wasm-split modules.
rules=$tmp/linked.txt
# Put `core` first, then `lines` + `drawings` from linked.txt (so `fx` and `warp` can depend on `+drawings`),
# then the rest of modules.txt (with `+drawings` on fx/warp and mesh/tiny.image on images), then the reader modules.
awk '
  /^core / {
    sub(/ eval\.walk.*$/, "")
    print
    while ((getline line < "scripts/linked.txt") > 0) if (line ~ /^(lines|drawings)[[:space:]]/) print line
    close("scripts/linked.txt")
    next
  }
  /^shapes[[:space:]]/ { sub(/^shapes[[:space:]]+[^[:space:]]+/, "& +lines") }
  /^text[[:space:]]/ { sub(/^text[[:space:]]+[^[:space:]]+/, "& +lines") }
  /^fx[[:space:]]/ { sub(/^fx[[:space:]]+[^[:space:]]+/, "& +drawings") }
  /^warp[[:space:]]/ { sub(/^warp[[:space:]]+[^[:space:]]+/, "& +drawings") }
  /^images[[:space:]]/ { sub(/^images[[:space:]]+[^[:space:]]+/, "& +drawings"); $0 = $0 " raster.fill_mesh raster.mark_mesh raster.mix_mesh tiny.image tn_image" }
  /^machine[[:space:]]/ { sub(/\+zip bl_machine/, "+zip engine.machine_call rg_open rg_close rg_cues rg_call rg_command rg_tick") }
  { print }
  END {
    keep = 0
    while ((getline line < "scripts/linked.txt") > 0) {
      if (line ~ /^[a-z]/) keep = (line ~ /^(original|reel|acts)[[:space:]]/)
      if (keep && line ~ /^([a-z]|>)/) print line
    }
    close("scripts/linked.txt")
  }
' scripts/modules.txt > "$rules"

sed -i 's/^pub const LINKED: bool = false/pub const LINKED: bool = true/' "$tmp/blood/eval/needs.blood"
grep -qxF 'pub const LINKED: bool = true' "$tmp/blood/eval/needs.blood"
sed -i '/^    deps: \[/a\        Dep { name: "tiny", caps: [] }\n        Dep { name: "reel", caps: [] }\n        Dep { name: "rig", caps: [] }
  s/"bl_\*"/"bl_*", "tn_*", "rl_*", "rg_*"/' "$tmp/blood/engine/package.blood"
for pkg in rig tiny reel; do sed -i '/^    ffi:/d' "$tmp/blood/$pkg/package.blood"; done
sed -i '/^@export/d' "$tmp/blood/rig/abi.blood"
cp scripts/rig.blood "$tmp/blood/engine/rig.blood"
sed -i 's/^@export(.*)/@inline(always)/' "$tmp/blood/tiny/abi.blood" "$tmp/blood/tiny/slots.blood" "$tmp/blood/reel/abi.blood"
cp scripts/linked.blood "$tmp/blood/tiny/linked.blood"
sed -e 's/^namespace both/namespace engine/' \
    -e 's/tn_load(data: \[u8\])/tn_load(data: [u8], modules: u32, shared: u64)/' \
    -e 's/tiny\.tn_load(data)/tiny.load_with(data, modules, shared)/' \
    -e 's/rl_load(data: \[u8\])/rl_load(data: [u8], modules: u32, shared: u64)/' \
    -e 's/reel\.tn_load(data)/reel.load_with(data, modules, shared)/' \
    scripts/levels/both/both.blood > "$tmp/blood/engine/compiled.blood"
printf '\n@export("tn_shared")\npub fn tn_shared() -> u64 { raster.new_shared() }\n' >> "$tmp/blood/engine/compiled.blood"
grep -qF 'tiny.load_with(data, modules, shared)' "$tmp/blood/engine/compiled.blood"
grep -qF 'reel.load_with(data, modules, shared)' "$tmp/blood/engine/compiled.blood"

# Preserve these entry points only here. Finished builds inline them.
sed -i '/^priv fn line(/i @inline(never)' "$tmp/blood/eval/stroke.blood"
sed -i '/^priv fn gradient(/i @inline(never)' "$tmp/blood/eval/paint.blood"
sed -i '/^priv fn \(build_ramp\|gradient_row\)(/i @inline(never)' "$tmp/blood/raster/paint.blood"
export BLODDIE_ASKERS='(tiny\.with_stage|reel\.with_stage|rig\.with_rig)\$'
