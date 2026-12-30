# Sourced by build-wasm.sh in the temporary Blood workspace. Keep the two readers'
# public roots in one package so LLVM can share everything below them.
rules=$tmp/linked.txt
sed -e '/^core /s/ eval.walk.*$//' -e 's/+zip bl_machine/+zip engine.machine_call rg_open rg_close rg_cues rg_call rg_command rg_tick/' scripts/modules.txt > "$rules"
cat scripts/linked.txt >> "$rules"
sed -i 's/^pub const LINKED: bool = false/pub const LINKED: bool = true/' "$tmp/blood/eval/needs.blood"
grep -qxF 'pub const LINKED: bool = true' "$tmp/blood/eval/needs.blood"
sed -i '/^    deps: \[/a\        Dep { name: "tiny", caps: [] }
  s/"bl_\*"/"bl_*", "tn_*", "rg_*"/' "$tmp/blood/engine/package.blood"
sed -i '/^    deps: \[/a\        Dep { name: "rig", caps: [] }' "$tmp/blood/engine/package.blood"
sed -i '/^    ffi:/d' "$tmp/blood/rig/package.blood"
sed -i '/^@export/d' "$tmp/blood/rig/abi.blood"
cp scripts/rig.blood "$tmp/blood/engine/rig.blood"
sed -i '/^    ffi:/d' "$tmp/blood/tiny/package.blood"
sed -i 's/^@export(.*)/@inline(always)/' "$tmp/blood/tiny/abi.blood" "$tmp/blood/tiny/slots.blood"
cp scripts/linked.blood "$tmp/blood/tiny/linked.blood"
# These checks fold to constants in finished players. In this build a file must
# never be able to call a module its host has not installed.
sed -i -E 's/dlist.built\(dlist\.(LINES|RAMPS|IMAGES|FX)\)/dlist.has(p.renderer.modules, dlist.\1)/g' \
  "$tmp/blood/tiny/draw.blood" "$tmp/blood/tiny/player.blood"
for part in LINES RAMPS IMAGES FX; do
  grep -qF "dlist.has(p.renderer.modules, dlist.$part)" "$tmp/blood/tiny/draw.blood"
done
grep -qF 'dlist.has(p.renderer.modules, dlist.IMAGES)' "$tmp/blood/tiny/player.blood"
sed -n '/^namespace both/,/^@export("rl_load")/p' scripts/levels/both/both.blood |
  sed 's/namespace both/namespace engine/; /rl_load/d; s/tn_load(data: \[u8\])/tn_load(data: [u8], modules: u32)/; s/tiny.tn_load(data)/tiny.load_with(data, modules)/' > "$tmp/blood/engine/compiled.blood"
grep -qF 'tiny.load_with(data, modules)' "$tmp/blood/engine/compiled.blood"

# Preserve these entry points only here. Finished builds inline them.
sed -i '/^priv fn line(/i @inline(never)' "$tmp/blood/eval/stroke.blood"
sed -i '/^priv fn gradient(/i @inline(never)' "$tmp/blood/eval/paint.blood"
sed -i '/^priv fn \(build_ramp\|gradient_row\)(/i @inline(never)' "$tmp/blood/raster/paint.blood"
export BLODDIE_ASKERS='(tiny\.with_stage|rig\.with_rig)\$'
