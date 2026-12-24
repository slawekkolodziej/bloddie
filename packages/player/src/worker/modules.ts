// Generated from scripts/modules.txt by scripts/modules.sh.
/** Path booleans, all modifiers but trims, repeaters, mask expansion, 3D layers, cameras and auto-orient. */
export const SHAPES = 1
/** Effects, layer styles, blurs and the blend modes that need floats. */
export const FX = 2
/** Text layers. */
export const TEXT = 4
/** Archives and compressed files. */
export const ZIP = 8

/** In the order of their bits, and written out one by one: bundlers look for exactly this expression. */
export const moduleUrls = {
  shapes: new URL('./shapes.wasm', import.meta.url),
  fx: new URL('./fx.wasm', import.meta.url),
  text: new URL('./text.wasm', import.meta.url),
  zip: new URL('./zip.wasm', import.meta.url),
}
