/** What is in an animation, as tags: `kind`, or `kind:detail`. */

const EFFECT: Record<number, string> = {
  20: 'tint', 21: 'fill',
  22: 'stroke', 23: 'tritone', 24: 'levels', 25: 'drop-shadow', 26: 'radial-wipe', 27: 'displacement', 28: 'matte3',
  29: 'gaussian-blur', 30: 'twirl', 31: 'mesh-warp', 32: 'wavy', 33: 'spherize', 34: 'puppet', 35: 'transform',
}
/** They draw nothing: expressions read them. */
const CONTROLS = new Set([0, 1, 2, 3, 4, 7, 10])
const MASK: Record<string, string> = { a: 'add', s: 'subtract', i: 'intersect', l: 'lighten', d: 'darken', f: 'difference' }
const MATTE = ['', 'alpha', 'alpha-inverted', 'luma', 'luma-inverted']
const BLEND = ['', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'hard-light', 'soft-light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity', 'add', 'hard-mix']
const STYLE = ['stroke', 'drop-shadow', 'inner-shadow', 'outer-glow', 'inner-glow', 'bevel', 'satin', 'color-overlay', 'gradient-overlay']
const SHAPE: Record<string, string> = {
  gf: 'gradient', gs: 'gradient', tm: 'trim', rp: 'repeater', rd: 'round-corners', mm: 'merge', pb: 'pucker', zz: 'zig-zag', op: 'offset', tw: 'twist',
}
/** Deeper than any tool nests groups. */
const DEEPEST = 64

const list = (it: unknown): any[] => (Array.isArray(it) ? it.filter((one) => one && typeof one === 'object') : [])
const isZero = (it: any) => !it || (!it.a && (Array.isArray(it.k) ? it.k.every((n: unknown) => n === 0) : !it.k))
/** Files can say anything here, and it ends up in a menu. */
const word = (it: unknown) => String(it).replace(/[^\w .-]+/g, ' ').trim().slice(0, 40) || 'unknown'

export interface Content {
  tags: string[]
  layers: number
  fonts: string[]
}

export function look(lottie: any): Content {
  const tags = new Set<string>()
  const comps = [lottie, ...list(lottie.assets)]
  let layers = 0
  for (const comp of comps) {
    for (const layer of list(comp.layers)) {
      layers++
      lookAtLayer(layer, tags)
    }
  }
  const chars = list(lottie.chars)
  if (tags.has('text')) tags.add(chars.length ? 'text:glyphs-inside' : 'text:needs-a-font')
  if (lottie.slots && Object.keys(lottie.slots).length) tags.add('slots')
  if (list(lottie.markers).length) tags.add('markers')
  if (hasExpression(comps)) tags.add('expressions')
  if (tags.has('motion-blur') && lottie.mb) tags.add('motion-blur:with-settings')
  const fonts = [...new Set(list(lottie.fonts?.list).map((it) => word(it.fName ?? it.fFamily)))].slice(0, 30)
  return { tags: [...tags].sort(), layers, fonts }
}

function lookAtLayer(layer: any, tags: Set<string>) {
  const add = (kind: string, detail?: string) => tags.add(kind).add(detail ? `${kind}:${detail}` : kind)
  if (layer.ty === 0) add('precomp')
  if (layer.ty === 2) add('images')
  if (layer.ty === 5) add('text')
  if (layer.ty === 6) add('sound')
  if (layer.ty === 9) add('video')
  if (layer.ty === 13) add('3d', 'camera')
  if (layer.ddd) add('3d')
  if (layer.tt) add('mattes', MATTE[layer.tt] ?? word(layer.tt))
  if (layer.bm) add('blend-modes', BLEND[layer.bm] ?? word(layer.bm))
  if (layer.ao) add('auto-orient')
  if (layer.tm) add('time-remap')
  if (layer.sr && layer.sr !== 1) add('time-stretch')
  if (layer.mb) add('motion-blur')
  if (!isZero(layer.ks?.sk)) add('skew')
  for (const mask of list(layer.masksProperties)) {
    if (mask.mode === 'n') continue
    add('masks', MASK[mask.mode] ?? word(mask.mode))
    if (mask.inv) add('masks', 'inverted')
    if (!isZero(mask.x)) add('masks', 'expansion')
    if (!isZero(mask.f)) add('masks', 'feather')
  }
  for (const effect of list(layer.ef)) lookAtEffect(effect, add)
  for (const style of list(layer.sy)) add('layer-styles', STYLE[style.ty] ?? word(style.ty))
  if (list(layer.t?.a).length) add('text', 'animator')
  if (layer.t?.p && Object.keys(layer.t.p).length) add('text', 'on-a-path')
  for (const shape of list(layer.shapes)) lookAtShape(shape, tags, 0)
}

function lookAtEffect({ ty, mn, nm }: any, add: (kind: string, detail?: string) => void) {
  const name = typeof mn === 'string' ? mn : ''
  // Bodymovin writes most of the ones it does not know as groups of type 5, with the name that After Effects has for them.
  const control = /^ADBE (\w+) Control$/.exec(name)?.[1]
  if (control || CONTROLS.has(ty) || /^Pseudo\//.test(name)) return add('effect-controls')
  add('effects', EFFECT[ty] ?? word(name.replace(/^ADBE /, '') || nm || ty).toLowerCase())
}

function lookAtShape(shape: any, tags: Set<string>, depth: number) {
  if (shape.hd || depth > DEEPEST) return
  const kind = SHAPE[shape.ty]
  if (kind) tags.add(kind)
  if (kind === 'gradient') tags.add(`gradient:${shape.t === 2 ? 'radial' : 'linear'}`)
  if (shape.ty === 'sh' && shape.ks?.a === 1) tags.add('morph')
  if (list(shape.d).length) tags.add('dashes')
  if (shape.bm) tags.add('blend-modes').add(`blend-modes:${BLEND[shape.bm] ?? word(shape.bm)}`)
  if (shape.ty === 'tr' && !isZero(shape.sk)) tags.add('skew')
  for (const child of list(shape.it)) lookAtShape(child, tags, depth + 1)
}

function hasExpression(root: unknown): boolean {
  const stack = [root]
  while (stack.length) {
    const node = stack.pop() as any
    if (!node || typeof node !== 'object') continue
    if (typeof node.x === 'string' && 'k' in node) return true
    for (const key in node) if (typeof node[key] === 'object') stack.push(node[key])
  }
  return false
}
