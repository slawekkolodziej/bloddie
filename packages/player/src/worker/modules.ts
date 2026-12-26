// Generated from scripts/modules.txt by scripts/modules.sh.
/** Path booleans, all modifiers but trims, repeaters, mask expansion, 3D layers, cameras and auto-orient. */
export const SHAPES = 1
/** Common effects, layer styles, blurs and the blend modes that need floats. */
export const FX = 2
/** Text layers. */
export const TEXT = 4
/** Archives and compressed files. */
export const ZIP = 8
/** Rare effects: wipes, strokes along masks, gradients and those that move pixels, and layers in perspective. */
export const WARP = 16
/** After Effects expressions. */
export const EXPR = 32
/** Decoded images: which are needed, how large, and drawing them. Glyphs with colors are images too. */
export const IMAGES = 64
/** Sounds: when which one plays. Only for hosts that play them. */
export const SOUND = 128
/** State machines of archives: their rules, blending from state to state, and what is under the pointer. */
export const MACHINE = 264
/** Effects that hardly any file has: puppet pins, echoes, glows, noise and what else bends, blurs or recolors. Motion blur. */
export const RARE = 528

/** In the order of their bits, and written out one by one: bundlers look for exactly this expression. */
export const moduleUrls = {
  shapes: /* @__PURE__ */ new URL('./shapes.wasm', import.meta.url),
  fx: /* @__PURE__ */ new URL('./fx.wasm', import.meta.url),
  text: /* @__PURE__ */ new URL('./text.wasm', import.meta.url),
  zip: /* @__PURE__ */ new URL('./zip.wasm', import.meta.url),
  warp: /* @__PURE__ */ new URL('./warp.wasm', import.meta.url),
  expr: /* @__PURE__ */ new URL('./expr.wasm', import.meta.url),
  images: /* @__PURE__ */ new URL('./images.wasm', import.meta.url),
  sound: /* @__PURE__ */ new URL('./sound.wasm', import.meta.url),
  machine: /* @__PURE__ */ new URL('./machine.wasm', import.meta.url),
  rare: /* @__PURE__ */ new URL('./rare.wasm', import.meta.url),
}

/** What a file that needs the module seems to have in it, or in its URL. */
export const hints: { [K in keyof typeof moduleUrls]?: RegExp } = {
  shapes: /"ty":\s*"(r[dp]|pb|zz|op|tw)"|"mm":\s*[2-5]|"ddd":\s*1|"ao":\s*1/,
  fx: /"ty":\s*2[013-589]\b|"sy":\s*\[\s*\{|"bm":\s*([36-9]|1[0-57])\b|"ADBE (Geo|HUE|Bri|Inv|Bla|Thr|Shi|Sim)/,
  text: /"t":\s*\{\s*"[adpm]":\s*[\[{]/,
  zip: /^PK|\.lottie([?#]|$)/,
  warp: /"ty":\s*(8|2[267])\b|"ADBE (Ramp|Str|Lin|Ven|Cor|Tile|Bul)/,
  expr: /"x":\s*"[^"]/,
  images: /"p":\s*"[^"]/,
}
