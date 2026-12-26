import type { Lottie } from "./corpus.ts"

const LAYER = ["precomp", "solid", "image", "null", "shape", "text", "audio", "video-placeholder", "image-sequence", "video", "image-placeholder", "guide", "adjustment", "camera", "light", "data"]
const SHAPE: Record<string, string> = {
  gr: "group", rc: "rect", el: "ellipse", sr: "star", sh: "path", fl: "fill", st: "stroke", gf: "gradient-fill",
  gs: "gradient-stroke", tm: "trim", rp: "repeater", rd: "round-corners", mm: "merge", pb: "pucker-bloat",
  zz: "zig-zag", op: "offset-path", tw: "twist", no: "no-style",
}
const EFFECT: Record<number, string> = {
  0: "slider", 1: "angle", 2: "color-control", 3: "point", 4: "checkbox", 7: "dropdown", 20: "tint", 21: "fill",
  22: "stroke", 23: "tritone", 24: "levels", 25: "drop-shadow", 26: "radial-wipe", 27: "displacement", 28: "matte3",
  29: "gaussian-blur", 30: "twirl", 31: "mesh-warp", 32: "wavy", 33: "spherize", 34: "puppet", 35: "transform",
}
const MASK: Record<string, string> = { n: "none", a: "add", s: "subtract", i: "intersect", l: "lighten", d: "darken", f: "difference" }
const BLEND = ["normal", "multiply", "screen", "overlay", "darken", "lighten", "color-dodge", "color-burn", "hard-light", "soft-light", "difference", "exclusion", "hue", "saturation", "color", "luminosity", "add", "hard-mix"]
const MATTE = ["none", "alpha", "alpha-inverted", "luma", "luma-inverted"]
const STYLE = ["stroke", "drop-shadow", "inner-shadow", "outer-glow", "inner-glow", "bevel", "satin", "color-overlay", "gradient-overlay"]

/** Too common to explain a failure, so left out. */
const NOISE = new Set(["shape:group", "shape:fill", "shape:path", "layer:shape", "layer:null", "layer:precomp"])

/** Bodymovin before 4.1.9 wrote colors as 0..255. */
export const LEGACY_COLORS = "legacy-colors"

/**
 * lottie-web marks layers it has prepared for itself, tangents made absolute among other things, and some
 * tools save them that way.
 */
export const PREPARED = "prepared-by-lottie-web"

export const EXPRESSION = "expression"

/** An expression with random numbers. lottie-web starts from new ones each time it opens a file. */
export const DICE = "random-numbers"
const THROWS = /\b(random|gaussRandom|seedRandom|wiggle)\s*\(/

/** A 3D layer or camera that moves along a curve, not along a line that hardly bends. */
export const PATH_IN_DEPTH = "path-in-depth"
/** Asked for by a layer and its composition, which is what it takes. */
export const MOTION_BLUR = "motion-blur"

/** What a file exercises, as `kind` or `kind:detail` tags. */
export function features(lottie: Lottie): string[] {
  const tags = new Set<string>()
  if (lottie.fonts?.list?.length) tags.add(lottie.chars?.length ? "text-glyphs" : "text-fonts")
  for (const layers of [lottie.layers, ...(lottie.assets ?? []).map((a) => a.layers)]) {
    if (lottie.mb?.sa && Array.isArray(layers) && layers.some((layer) => layer?.mb)) tags.add(MOTION_BLUR)
    if (Array.isArray(layers)) for (const layer of layers) layerFeatures(layer, tags, Math.max(lottie.w, lottie.h) / 100)
  }
  if (olderThan(lottie.v, [4, 1, 9])) tags.add(LEGACY_COLORS)
  const code = expressions([lottie.layers, lottie.assets])
  if (code.length) tags.add(EXPRESSION)
  if (code.some((it) => THROWS.test(it))) tags.add(DICE)
  return [...tags].filter((t) => !NOISE.has(t)).sort()
}

function layerFeatures(layer: any, tags: Set<string>, bend: number): void {
  if (!layer) return
  tags.add(`layer:${LAYER[layer.ty] ?? layer.ty}`)
  if (layer.completed) tags.add(PREPARED)
  if (layer.tt) tags.add(`matte:${MATTE[layer.tt] ?? layer.tt}`)
  if (layer.tp !== undefined) tags.add("matte-parent")
  if (layer.bm) tags.add(`blend:${BLEND[layer.bm] ?? layer.bm}`)
  if (layer.ddd) tags.add("3d")
  if ((layer.ddd || layer.ty === 13) && isCurved(layer.ks?.p, bend)) tags.add(PATH_IN_DEPTH)
  if (layer.ao) tags.add("auto-orient")
  if (layer.tm) tags.add("time-remap")
  if (layer.sr && layer.sr !== 1) tags.add("time-stretch")
  if (layer.ks?.sk && !isZero(layer.ks.sk)) tags.add("skew")
  for (const mask of layer.masksProperties ?? []) {
    tags.add(`mask:${MASK[mask.mode] ?? mask.mode}`)
    if (mask.inv) tags.add("mask-inverted")
    if (mask.x && !isZero(mask.x)) tags.add("mask-expansion")
    if (mask.f && !isZero(mask.f)) tags.add("mask-feather")
  }
  for (const effect of layer.ef ?? []) tags.add(`effect:${EFFECT[effect.ty] ?? effect.mn ?? effect.ty}`)
  for (const style of layer.sy ?? []) tags.add(`style:${STYLE[style.ty] ?? style.ty}`)
  if (layer.t?.a?.length) tags.add("text-animator")
  if (layer.t?.p && Object.keys(layer.t.p).length) tags.add("text-path")
  for (const shape of layer.shapes ?? []) shapeFeatures(shape, tags, 0)
}

function shapeFeatures(shape: any, tags: Set<string>, depth: number): void {
  if (!shape || shape.hd || depth > 64) return
  if (shape.ty !== "tr") tags.add(`shape:${SHAPE[shape.ty] ?? shape.ty}`)
  if (shape.ty === "tr" && shape.sk && !isZero(shape.sk)) tags.add("skew")
  if (shape.d instanceof Array && shape.d.length) tags.add("dash")
  if (shape.bm) tags.add(`blend:${BLEND[shape.bm] ?? shape.bm}`)
  if (shape.ty === "fl" && shape.r === 2) tags.add("even-odd")
  if (shape.ty === "sh" && shape.ks?.a === 1) tags.add("morph")
  if ((shape.ty === "gf" || shape.ty === "gs") && shape.t === 2) tags.add("gradient-radial")
  if (shape.ty === "tm" && shape.m === 2) tags.add("trim-individually")
  for (const child of shape.it ?? []) shapeFeatures(child, tags, depth + 1)
}

function olderThan(version: string | undefined, limit: number[]): boolean {
  const parts = version?.split(".").map(Number)
  const at = limit.findIndex((n, i) => (parts?.[i] ?? n) !== n)
  return at >= 0 && parts![at] < limit[at]
}

/** Whether a position gets further than `bend` from the straight line between two keyframes. */
function isCurved(position: any, bend: number): boolean {
  if (!position?.a || !Array.isArray(position.k)) return false
  return position.k.some((key: any, i: number) => {
    const end = key.e ?? position.k[i + 1]?.s
    if (!key.s || !end || !key.to || !key.ti) return false
    const way = end.map((x: number, axis: number) => x - key.s[axis])
    const far = Math.hypot(...way)
    return [0.25, 0.5, 0.75].some((t) => {
      const [start, stop] = [3 * (1 - t) ** 2 * t, 3 * (1 - t) * t * t]
      const off = way.map((_: number, axis: number) => start * (key.to[axis] ?? 0) + stop * (key.ti[axis] ?? 0))
      return (far ? Math.hypot(...cross(way, off)) / far : Math.hypot(...off)) > bend
    })
  })
}

const cross = ([a, b, c = 0]: number[], [x, y, z = 0]: number[]) => [b * z - c * y, c * x - a * z, a * y - b * x]

function isZero(property: any): boolean {
  return !property.a && (Array.isArray(property.k) ? property.k.every((v: unknown) => v === 0) : !property.k)
}

function expressions(root: unknown): string[] {
  const found: string[] = []
  const stack = [root]
  while (stack.length) {
    const node = stack.pop() as any
    if (!node || typeof node !== "object") continue
    if (typeof node.x === "string" && "k" in node) found.push(node.x)
    for (const key in node) stack.push(node[key])
  }
  return found
}
