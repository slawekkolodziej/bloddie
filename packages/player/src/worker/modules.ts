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

/** What a file that needs the module seems to have in it, or in its URL. */
export const hints: { [K in keyof typeof moduleUrls]?: RegExp } = {
  shapes: /"ty":\s*"(r[dp]|pb|zz|op|tw)"|"mm":\s*[2-5]|"ddd":\s*1|"ao":\s*1/,
  fx: /"ty":\s*(2\d|3[0-3])\b|"sy":\s*\[\s*\{|"bm":\s*([36-9]|1[0-57])\b/,
  text: /"t":\s*\{\s*"d":/,
  zip: /^PK|\.lottie([?#]|$)/,
}
