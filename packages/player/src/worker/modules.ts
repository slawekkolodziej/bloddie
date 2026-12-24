// Generated from scripts/modules.txt by scripts/modules.sh.
/** Path booleans, all modifiers but trims, repeaters, mask expansion, 3D layers, cameras and auto-orient. */
export const SHAPES = 1
/** Common effects, layer styles, blurs and the blend modes that need floats. */
export const FX = 2
/** Text layers. */
export const TEXT = 4
/** Archives and compressed files. */
export const ZIP = 136
/** Rare effects: wipes, strokes along masks, gradients and those that move pixels. */
export const WARP = 16
/** After Effects expressions. */
export const EXPR = 32
/** Decoded images: which are needed, how large, and drawing them. Glyphs with colors are images too. */
export const IMAGES = 64
/** Lottie JSON. Everything needs it that is not compiled, which a URL says at its end and data at its start. */
export const PARSE = 128
/** Compiled animations. */
export const BINARY = 256

/** In the order of their bits, and written out one by one: bundlers look for exactly this expression. */
export const moduleUrls = {
  shapes: new URL('./shapes.wasm', import.meta.url),
  fx: new URL('./fx.wasm', import.meta.url),
  text: new URL('./text.wasm', import.meta.url),
  zip: new URL('./zip.wasm', import.meta.url),
  warp: new URL('./warp.wasm', import.meta.url),
  expr: new URL('./expr.wasm', import.meta.url),
  images: new URL('./images.wasm', import.meta.url),
  parse: new URL('./parse.wasm', import.meta.url),
  binary: new URL('./binary.wasm', import.meta.url),
}

/** What a file that needs the module seems to have in it, or in its URL. */
export const hints: { [K in keyof typeof moduleUrls]?: RegExp } = {
  shapes: /"ty":\s*"(r[dp]|pb|zz|op|tw)"|"mm":\s*[2-5]|"ddd":\s*1|"ao":\s*1/,
  fx: /"ty":\s*2[013-589]\b|"sy":\s*\[\s*\{|"bm":\s*([36-9]|1[0-57])\b|"ADBE (Geometry2|HUE|Bright|Inv|Black|Thr|Shift|Simple)/,
  text: /"t":\s*\{\s*"[adpm]":\s*[\[{]/,
  zip: /^PK|\.lottie([?#]|$)/,
  warp: /"ty":\s*(8|2[267])\b|"ADBE (Ramp|Stroke|Linear|Ven|Corner|Tile|Bulge)/,
  expr: /"x":\s*"[^"]/,
  images: /"p":\s*"[^"]/,
  parse: /^(?![\xb1\xb2]|[^{]*\.blo([?#]|$))[^]/,
  binary: /^[\xb1\xb2]|\.blo([?#]|$)/,
}
