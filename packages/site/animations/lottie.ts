/**
 * Writes Lottie files from drawings in SVG path syntax. Things are listed from back to front, as one paints them; Lottie
 * wants the opposite. Numbers have two decimals, so that the files stay small.
 */
export type Point = [x: number, y: number]
type Value = number | number[]
export type Ease = readonly [ox: number, oy: number, ix: number, iy: number] | 'hold'
/** A frame, the value there, and how it goes on to the next. */
export type Key<T = Value> = [frame: number, value: T, ease?: Ease]
export type Moving = Value | Key[]

export const ease = {
  linear: [0, 0, 1, 1],
  both: [0.5, 0, 0.5, 1],
  soft: [0.37, 0, 0.63, 1],
  out: [0.16, 0.8, 0.3, 1],
  in: [0.6, 0, 0.9, 0.5],
  /** Free fall and its way up: a parabola. */
  fall: [0.33, 0, 0.67, 0.33],
  rise: [0.33, 0.67, 0.67, 1],
  /** Goes too far and comes back. */
  over: [0.3, 0.6, 0.4, 1.5],
  hold: 'hold',
} as const satisfies Record<string, Ease>

export const INK = '#0b0a0a', RED = '#ea2a44', DARK = '#a3142b', BONE = '#f4ece3', DEEP = '#4a0b17'

const round = (n: number) => Math.round(n * 100) / 100 + 0
const list = (v: Value) => (Array.isArray(v) ? v.map(round) : round(v))
const many = (v: Value) => (Array.isArray(v) ? v : [v]).map(round)
const fine = (v: Value) => (Array.isArray(v) ? v : [v]).map((n) => Math.round(n * 1e5) / 1e5)
/** Seconds have to be rounded, and a moment too early is the end of what comes before. So it is this part of a frame late. */
const SAFE = 0.002
const isKeys = (v: Moving | Key<string>[]): v is Key[] => Array.isArray(v) && Array.isArray(v[0])
const color = (hex: string) => [1, 3, 5].map((i) => Math.round((parseInt(hex.slice(i, i + 2), 16) / 255) * 1000) / 1000)

const handles = (by: Exclude<Ease, 'hold'>) => ({ o: { x: [by[0]], y: [by[1]] }, i: { x: [by[2]], y: [by[3]] } })
function keyed<T>(keys: Key<T>[], write: (value: T) => unknown[]) {
  return { a: 1, k: keys.map(([t, value, by = ease.both], i) => ({ t: round(t), s: write(value), ...(i < keys.length - 1 && (by === 'hold' ? { h: 1 } : handles(by))) })) }
}
export const property = (v: Moving, digits = 2) => (isKeys(v) ? keyed(v, digits > 2 ? fine : many) : { a: 0, k: list(v) })

// Paths

interface Outline { c: boolean; v: Point[]; i: Point[]; o: Point[] }
const plus = ([a, b]: Point, [c, d]: Point): Point => [a + c, b + d]
const minus = ([a, b]: Point, [c, d]: Point): Point => [a - c, b - d]

/** Knows M L H V C S Q Z, also relative. */
export function outlines(d: string): Outline[] {
  // Sines give numbers like 1e-15.
  const parts = [...d.replace(/-?[\d.]+e-\d+/g, '0').matchAll(/([a-z])([^a-z]*)/gi)]
  const all: Outline[] = []
  let at: Point = [0, 0], from: Point = [0, 0], last: Point | undefined
  let line: Outline | undefined
  const to = (p: Point, a: Point = at, b: Point = p) => {
    line!.o[line!.o.length - 1] = minus(a, at)
    line!.v.push(p); line!.i.push(minus(b, p)); line!.o.push([0, 0])
    at = p
  }
  for (const [, letter, text] of parts) {
    const n = (text!.match(/-?(\d+\.?\d*|\.\d+)/g) ?? []).map(Number)
    const upper = letter!.toUpperCase(), base = (): Point => (letter === upper ? [0, 0] : at)
    const point = (i: number, b: Point): Point => plus([n[i]!, n[i + 1]!], b)
    if (upper === 'Z') {
      const first = line!.v[0]!, end = line!.v.at(-1)!
      line!.c = true
      // Ends where it began: one point instead of two.
      if (line!.v.length > 1 && Math.hypot(first[0] - end[0], first[1] - end[1]) < 0.01) { line!.i[0] = line!.i.pop()!; line!.v.pop(); line!.o.pop() }
      at = from
      continue
    }
    for (let i = 0; i < n.length; ) {
      const b = base()
      if (upper === 'M' && i === 0) { at = from = point(0, b); line = { c: false, v: [at], i: [[0, 0]], o: [[0, 0]] }; all.push(line); i += 2 }
      else if (upper === 'M' || upper === 'L') { to(point(i, b)); i += 2 }
      else if (upper === 'H') { to([n[i]! + b[0], at[1]]); i++ }
      else if (upper === 'V') { to([at[0], n[i]! + b[1]]); i++ }
      else if (upper === 'C') { const c = point(i + 2, b); to(point(i + 4, b), point(i, b), c); last = c; i += 6; continue }
      else if (upper === 'S') { const a: Point = last ? minus([at[0] * 2, at[1] * 2], last) : at, c = point(i, b); to(point(i + 2, b), a, c); last = c; i += 4; continue }
      else if (upper === 'Q') {
        const q = point(i, b), p = point(i + 2, b), third = (x: Point): Point => [x[0] + (q[0] - x[0]) * (2 / 3), x[1] + (q[1] - x[1]) * (2 / 3)]
        to(p, third(at), third(p)); i += 4
      } else throw new Error(`What is ${letter}?`)
      last = undefined
    }
  }
  return all
}
const written = ({ c, v, i, o }: Outline) => ({ c, v: v.map(many), i: i.map(many), o: o.map(many) })

/** Points along it, for whoever has to know what is inside. */
export function polygon(d: string, steps = 24): Point[][] {
  return outlines(d).map(({ c, v, i, o }) => {
    const points: Point[] = []
    for (let k = 0; k < (c ? v.length : v.length - 1); k++) {
      const a = v[k]!, e = v[(k + 1) % v.length]!, b = plus(a, o[k]!), f = plus(e, i[(k + 1) % v.length]!)
      for (let s = 0; s < steps; s++) {
        const t = s / steps, u = 1 - t
        points.push([0, 1].map((x) => u * u * u * a[x]! + 3 * u * u * t * b[x]! + 3 * u * t * t * f[x]! + t * t * t * e[x]!) as Point)
      }
    }
    return points
  })
}
export function inside(all: Point[][], [x, y]: Point) {
  let is = false
  for (const p of all) for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [a, b] = p[i]!, [c, d] = p[j]!
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) is = !is
  }
  return is
}
const distance = (all: Point[][], [x, y]: Point) => {
  let least = Infinity
  for (const p of all) for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [a, b] = p[j]!, [c, d] = p[i]!, l = (c - a) ** 2 + (d - b) ** 2
    const t = l ? Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / l)) : 0
    least = Math.min(least, Math.hypot(a + t * (c - a) - x, b + t * (d - b) - y))
  }
  return least
}

export const circle = (r: number, x = 0, y = 0, ry = r) => {
  const k = 0.5523
  return `M${x} ${y - ry}C${x + r * k} ${y - ry} ${x + r} ${y - ry * k} ${x + r} ${y}C${x + r} ${y + ry * k} ${x + r * k} ${y + ry} ${x} ${y + ry}C${x - r * k} ${y + ry} ${x - r} ${y + ry * k} ${x - r} ${y}C${x - r} ${y - ry * k} ${x - r * k} ${y - ry} ${x} ${y - ry}Z`
}
/** A box around its middle, with round corners. */
export const box = (w: number, h: number, r = 0, x = 0, y = 0) => {
  const [l, t, R, b] = [x - w / 2, y - h / 2, x + w / 2, y + h / 2], c = r * 0.45
  return r ? `M${l + r} ${t}H${R - r}C${R - c} ${t} ${R} ${t + c} ${R} ${t + r}V${b - r}C${R} ${b - c} ${R - c} ${b} ${R - r} ${b}H${l + r}C${l + c} ${b} ${l} ${b - c} ${l} ${b - r}V${t + r}C${l} ${t + c} ${l + c} ${t} ${l + r} ${t}Z` : `M${l} ${t}H${R}V${b}H${l}Z`
}
/** Through all points, smoothly. */
export function smooth(points: Point[], closed = false, tension = 1 / 6) {
  const n = points.length, at = (i: number) => (closed ? points[(i + n) % n]! : points[Math.max(0, Math.min(n - 1, i))]!)
  let d = `M${points[0]!.join(' ')}`
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    d += `C${b[0] + (c[0] - a[0]) * tension} ${b[1] + (c[1] - a[1]) * tension} ${c[0] - (e[0] - b[0]) * tension} ${c[1] - (e[1] - b[1]) * tension} ${c[0]} ${c[1]}`
  }
  return closed ? d + 'Z' : d
}

/**
 * The shade of an engraving: parallel lines on the side away from the light. They fill what is inside of the shape but not
 * inside of the same shape moved towards the light by `light`.
 */
export function hatch(d: string, { light = [-14, -14] as Point, gap = 8, angle = -45, edge = 5, shift = 0, least = 4, only = (_: Point) => true as boolean } = {}) {
  const shape = polygon(d), all = shape.flat()
  const moved = shape.map((line) => line.map((p) => plus(p, light)))
  const a = (angle * Math.PI) / 180, along: Point = [Math.cos(a), Math.sin(a)], across: Point = [-along[1], along[0]]
  const reach = Math.max(...all.map((p) => Math.hypot(...p))) + gap
  let out = ''
  for (let k = -Math.ceil(reach / gap); k <= reach / gap; k++) {
    let start: Point | undefined, end: Point | undefined
    const done = () => { if (start && end && Math.hypot(end[0] - start[0], end[1] - start[1]) >= least) out += `M${round(start[0])} ${round(start[1])}L${round(end[0])} ${round(end[1])}`; start = end = undefined }
    for (let s = -reach; s <= reach; s += 0.5) {
      const p: Point = [0, 1].map((x) => along[x]! * s + across[x]! * (k * gap + shift)) as Point
      if (inside(shape, p) && !inside(moved, p) && distance(shape, p) >= edge && only(p)) { start ??= p; end = p } else done()
    }
    done()
  }
  return out
}

// Drawings

interface Look { fill?: string | Key<string>[]; stroke?: string | Key<string>[]; width?: number; cap?: 'round' | 'butt'; trim?: { from?: Moving; to?: Moving; shift?: Moving }; alpha?: number | Key[] }
/** `at` with `x` and `y` moves both on their own, as a throw does. */
interface Place { at?: Moving | { x: Moving; y: Moving }; pivot?: Point; turn?: Moving; size?: Moving; fade?: Moving; slots?: { at?: string; size?: string } }
export type Drawing = Record<string, unknown>

const spread = (v: Moving): Moving => (isKeys(v) ? v.map(([t, x, by]): Key => [t, Array.isArray(x) ? x : [x, x], by]) : Array.isArray(v) ? v : [v, v])
const transform = ({ at = [0, 0], pivot = [0, 0], turn = 0, size = 100, fade = 100, slots }: Place) => ({ p: { ...(typeof at === 'object' && 'x' in at ? { s: true, x: property(at.x), y: property(at.y) } : property(at)), ...(slots?.at && { sid: slots.at }) }, a: property(pivot), s: { ...property(spread(size)), ...(slots?.size && { sid: slots.size }) }, r: property(turn), o: property(fade) })

/** `d` is a path, or keys of paths with equally many points. */
export function draw(d: string | Key<string>[], look: Look, place: Place = {}): Drawing {
  const shapes = typeof d === 'string'
    ? outlines(d).map((line) => ({ ty: 'sh', ks: { a: 0, k: written(line) } }))
    : outlines(d[0]![1]).map((_, n) => ({ ty: 'sh', ks: keyed(d, (path) => [written(outlines(path)[n]!)]) }))
  const colored = (it: string | Key<string>[]) => (typeof it === 'string' ? { a: 0, k: color(it) } : keyed(it, color))
  const paint = look.fill
    ? { ty: 'fl', c: colored(look.fill), o: property(look.alpha ?? 100), r: 1 }
    : { ty: 'st', c: colored(look.stroke!), o: property(look.alpha ?? 100), w: { a: 0, k: look.width ?? 3 }, lc: look.cap === 'butt' ? 1 : 2, lj: 2 }
  const trim = look.trim && { ty: 'tm', s: property(look.trim.from ?? 0), e: property(look.trim.to ?? 100), o: property(look.trim.shift ?? 0), m: 1 }
  return { ty: 'gr', it: [...shapes, ...(trim ? [trim] : []), paint, { ty: 'tr', ...transform(place) }] }
}
/** Drawings that move together. */
export const group = (place: Place, ...of: Drawing[]): Drawing => ({ ty: 'gr', it: [...of.reverse(), { ty: 'tr', ...transform(place) }] })

export interface Layer extends Place {
  name: string; in?: string; of?: Drawing[]; from?: number; to?: number
  /** Instead of drawings: another composition, whose time goes as these keys say, in frames. */
  shows?: { asset: Asset; time: Key[] }
}
/** A composition for layers to show. */
export interface Asset { id: string; size: Point; frames: number; layers: Layer[] }
/**
 * Plays one sound again and again, one after the other, as a sampler does: by remapping its time. So a song of thousands of
 * notes has a few dozen layers. `notes` say when, until when, how fast (which is how high) and how loud, from 0 to 1.
 */
export interface Voice { file: string; from: number; to: number; notes: [at: number, end: number, rate: number, gain: number][] }
/** MP3 begins with silence, and browsers do not agree on cutting it off if the file says how much. Ours does not say. */
const SILENCE = 1105 / 32_000
export const layer = (name: string, place: Omit<Layer, 'name' | 'of'>, ...of: Drawing[]): Layer => ({ name, ...place, of })

function layersOf(layers: Layer[], frames: number, who: string, fps: number) {
  const all = [...layers].reverse(), index = new Map(all.map((it, i) => [it.name, i + 1]))
  if (index.size < all.length) throw new Error(`${who}: two layers have the same name`)
  return all.map((it, i) => ({
    ddd: 0, ty: it.shows ? 0 : it.of?.length ? 4 : 3, ind: i + 1, nm: it.name, sr: 1, ...(it.in && { parent: index.get(it.in) ?? fail(it.in) }),
    ks: transform(it), ip: it.from ?? 0, op: it.to ?? frames, st: 0, bm: 0, ...(it.of?.length && { shapes: [...it.of].reverse() }),
    ...(it.shows && { refId: it.shows.asset.id, w: it.shows.asset.size[0], h: it.shows.asset.size[1], tm: property(it.shows.time.map(([t, frame, by]): Key => [t, ((frame as number) + SAFE) / fps, by]), 4) }),
  }))
}
function voice({ file, from, to, notes }: Voice, ind: number, fps: number) {
  const time: Key[] = [], loud: Key[] = []
  for (const [at, end, rate, gain] of notes) {
    time.push([at, SILENCE, ease.linear], [end, SILENCE + (rate * (end - at)) / fps, 'hold'])
    if (gain * 100 !== loud.at(-1)?.[1]) loud.push([at, gain * 100, 'hold'])
  }
  return { ty: 6, ind, nm: `${file} ${ind}`, refId: file, sr: 1, ip: from, op: to, st: 0, tm: property(time, 4), au: { lv: property(loud.length > 1 ? loud : (loud[0]?.[1] ?? 0)) } }
}

export function scene(name: string, [w, h]: Point, frames: number, layers: Layer[], markers: Record<string, [number, number]> = {}, voices: Voice[] = [], fps = 60) {
  const shown = new Map<string, Asset>()
  const find = (all: Layer[]) => { for (const { shows } of all) if (shows && !shown.has(shows.asset.id)) { shown.set(shows.asset.id, shows.asset); find(shows.asset.layers) } }
  find(layers)
  return {
    v: '5.9.0', fr: fps, ip: 0, op: frames, w, h, nm: name, ddd: 0,
    assets: [
      ...[...shown.values()].map((it) => ({ id: it.id, layers: layersOf(it.layers, it.frames, it.id, fps) })),
      ...[...new Set(voices.map((it) => it.file))].map((file) => ({ id: file, u: '/u/', p: `${file}.mp3`, e: 0 })),
    ],
    layers: [...layersOf(layers, frames, name, fps), ...voices.map((it, i) => voice(it, 1000 + i, fps))],
    ...(Object.keys(markers).length && { markers: Object.entries(markers).map(([cm, [tm, end]]) => ({ cm, tm, dr: end - tm })) }),
  }
}
const fail = (name: string) => { throw new Error(`No layer ${name}`) }

/** Always the same luck. */
export const luck = (seed: number) => () => (seed = (seed * 48271) % 2147483647) / 2147483647
