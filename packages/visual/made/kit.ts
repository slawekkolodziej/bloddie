import { exported } from "./bodymovin.ts"
import { Font, type Glyph } from "./outlines.ts"

/** What an expression has to come to `t` seconds into the composition, worked out without any player. */
export type Expected<T = unknown> = (t: number, frame: number) => T

/** A property: a value, or keyframes, and perhaps an expression as it is typed into After Effects. */
export interface Prop {
  k: any
  x?: string
  /** Keyframes, if those say it. */
  expected?: Expected | Prop
}

export interface Doc {
  /** Lines end with `\r`. */
  t: string
  size: number
  font?: "Regular" | "Bold" | "Black"
  color?: string | number[]
  /** 0 left, 1 right, 2 center. */
  j?: 0 | 1 | 2
  tracking?: number
  leading?: number
  stroke?: string | number[]
  strokeWidth?: number
}

export interface Scene {
  /** What it shows, as the name of the composition. */
  title: string
  w?: number
  h?: number
  /** In seconds. */
  length: number
  layers: any[]
  /** Characters that only expressions write. */
  chars?: string
}

export const RATE = 30

export const color = (hex: string): number[] => [...hex.matchAll(/\w\w/g)].map(([h]) => Math.round((parseInt(h, 16) / 255) * 1e4) / 1e4).concat(1).slice(0, 4)

/** `value` with the expression `source`. */
export const ex = (value: any, source: string, expected?: Expected | Prop): Prop => ({ ...(isProp(value) ? value : { k: value }), x: source, expected })

/** Keyframes at seconds, eased in and out. */
export function keys(...list: [at: number, value: number | number[], hold?: boolean][]): Prop {
  return {
    k: list.map(([at, value, hold], i) => {
      const s = [value].flat()
      if (i === list.length - 1) return { t: at * RATE, s }
      if (hold) return { t: at * RATE, s, h: 1 }
      const each = (v: number) => s.map(() => v)
      return { t: at * RATE, s, i: { x: each(0.4), y: each(1) }, o: { x: each(0.6), y: each(0) } }
    }),
  }
}

const isProp = (v: any): v is Prop => v !== null && typeof v === "object" && !Array.isArray(v) && "k" in v
const isAnimated = (k: any) => Array.isArray(k) && typeof k[0] === "object" && "t" in k[0]
const prop = (v: any): any => {
  const { k, x, expected } = isProp(v) ? v : { k: v }
  return { a: isAnimated(k) ? 1 : 0, k, ...(x === undefined ? {} : { x, expected }) }
}

export interface Place {
  p?: any
  s?: any
  r?: any
  o?: any
  a?: any
  /** Index of the parent. */
  parent?: number
  effects?: any[]
}

function layer(ty: number, nm: string, place: Place, more: object): any {
  const { p = [0, 0, 0], s = [100, 100, 100], r = 0, o = 100, a = [0, 0, 0], parent, effects } = place
  return {
    ddd: 0, ty, nm, sr: 1, ...(parent ? { parent } : {}),
    ks: { o: prop(o), r: prop(r), p: prop(p), a: prop(a), s: prop(s) }, ao: 0,
    ...(effects ? { ef: effects } : {}), ...more, st: 0, bm: 0,
  }
}

export const shapes = (nm: string, place: Place, ...items: any[]): any => layer(4, nm, place, { shapes: items })
export const empty = (nm: string, place: Place): any => layer(3, nm, place, {})
export const solid = (hex: string, w = 400, h = 300): any => layer(1, "Background", { p: [w / 2, h / 2, 0], a: [w / 2, h / 2, 0] }, { sw: w, sh: h, sc: hex })

/** `x` is the expression of the source text. */
export function text(nm: string, place: Place, doc: Doc, x?: string, expected?: Expected<string | Partial<Doc>>): any {
  // lottie-web draws an old text or none when an expression comes to the very text in the file.
  const d: any = { k: [{ s: document(x === undefined || expected ? doc : { ...doc, t: "Text" }), t: 0 }] }
  if (x !== undefined) Object.assign(d, { x, expected: expected && ((t: number, f: number) => document({ ...doc, ...asDoc(expected(t, f)) })) })
  return layer(5, nm, place, { t: { d, p: {}, m: { g: 1, a: prop([0, 0]) }, a: [] } })
}

const asDoc = (v: string | Partial<Doc>): Partial<Doc> => (typeof v === "string" ? { t: v } : v)

const rgb = (c: string | number[]) => (typeof c === "string" ? color(c).slice(0, 3) : c)
const document = (d: Doc) => ({
  s: d.size, f: `Lato-${d.font ?? "Bold"}`, t: d.t, ca: 0, j: d.j ?? 2, tr: d.tracking ?? 0, lh: d.leading ?? d.size * 1.2, ls: 0,
  fc: rgb(d.color ?? "#1f2a44"), ...(d.stroke ? { sc: rgb(d.stroke), sw: d.strokeWidth, of: true } : {}),
})

export const group = (nm: string, items: any[], place: Place = {}): any => ({
  ty: "gr", nm, np: items.length, cix: 2, bm: 0, hd: false,
  it: [...items, { ty: "tr", p: prop(place.p ?? [0, 0]), a: prop(place.a ?? [0, 0]), s: prop(place.s ?? [100, 100]), r: prop(place.r ?? 0), o: prop(place.o ?? 100), sk: prop(0), sa: prop(0), nm: "Transform" }],
})
export const rect = (s: any, r: any = 0, p: any = [0, 0]): any => ({ ty: "rc", d: 1, s: prop(s), p: prop(p), r: prop(r), nm: "Rectangle Path 1", hd: false })
export const ellipse = (s: any, p: any = [0, 0]): any => ({ ty: "el", d: 1, s: prop(s), p: prop(p), nm: "Ellipse Path 1", hd: false })
export const path = (k: any): any => ({ ty: "sh", ks: prop(k), nm: "Path 1", hd: false })
export const fill = (c: any, o: any = 100): any => ({ ty: "fl", c: prop(typeof c === "string" ? color(c) : c), o: prop(o), r: 1, bm: 0, nm: "Fill 1", hd: false })
export const stroke = (c: any, w: any, o: any = 100): any => ({ ty: "st", c: prop(typeof c === "string" ? color(c) : c), o: prop(o), w: prop(w), lc: 2, lj: 2, bm: 0, nm: "Stroke 1", hd: false })
export const trim = (s: any, e: any, o: any = 0): any => ({ ty: "tm", s: prop(s), e: prop(e), o: prop(o), m: 1, nm: "Trim Paths 1", hd: false })
/** Straight lines through `points`. */
export const line = (points: number[][], c = false): any => ({ v: points, i: points.map(() => [0, 0]), o: points.map(() => [0, 0]), c })

const control = (ty: number, inner: number, kind: string, nm: string, field: string, v: any) => ({
  ty, nm, np: 3, mn: `ADBE ${kind} Control`, en: 1, ef: [{ ty: inner, nm: field, mn: `ADBE ${kind} Control-0001`, v: prop(v) }],
})
export const slider = (nm: string, v: any): any => control(5, 0, "Slider", nm, "Slider", v)
export const checkbox = (nm: string, v: any): any => control(5, 7, "Checkbox", nm, "Checkbox", v)
export const picker = (nm: string, v: any): any => control(5, 2, "Color", nm, "Color", typeof v === "string" ? color(v) : v)

let fonts: Record<string, Font> | undefined

/** The file as bodymovin writes it and, if the expressions say what they have to come to, the same animation without any. */
export function build(scene: Scene): { file: any; expected?: any } {
  const { title, w = 400, h = 300, length } = scene
  const op = length * RATE
  const layers = scene.layers.map((l, i) => ({ ...l, ind: i + 1, ip: 0, op }))
  const file = { v: "5.13.0", fr: RATE, ip: 0, op, w, h, nm: title, ddd: 0, assets: [], fonts: { list: [] as any[] }, layers, markers: [] as any[], chars: [] as any[] }
  const missing: string[] = []
  const compiled = walk(layers, (p) => ({ ...rest(p), x: exported(p.x) }))
  const known = walk(layers, (p) => (p.expected ? frames(p, op) : (missing.push(p.x), p)))
  const styles = new Set([...JSON.stringify([layers, known]).matchAll(/"Lato-(\w+)"/g)].map((m) => m[1]!))
  fonts ??= Object.fromEntries(["Regular", "Bold", "Black"].map((s) => [s, new Font(`Lato:${s.toLowerCase()}`)]))
  const used = [...JSON.stringify([compiled, known]).matchAll(/"t":"((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`)).join("") + (scene.chars ?? "")
  for (const style of ["Regular", "Bold", "Black"].filter((s) => styles.has(s))) {
    const font = fonts[style]!
    file.fonts.list.push({ origin: 0, fPath: "", fClass: "", fFamily: "Lato", fWeight: "", fStyle: style, fName: `Lato-${style}`, ascent: round(font.ascent) })
    for (const ch of [...new Set(used)].sort()) file.chars.push(char(ch, style, ch < " " ? { width: 0, contours: [] } : font.glyph(ch)))
  }
  if (!styles.size) Object.assign(file, { fonts: undefined, chars: undefined })
  if (missing.length === count(layers)) return { file: { ...file, layers: compiled } }
  if (missing.length) throw new Error(`${title}: nothing says what this comes to: ${missing[0]}`)
  return { file: { ...file, layers: compiled }, expected: { ...file, layers: known } }
}

const round = (x: number) => Math.round(x * 1e4) / 1e4
const short = (x: number) => Math.round(x * 100) / 100
const rest = ({ expected, ...p }: any) => p

function char(ch: string, style: string, { width, contours }: Glyph): any {
  const paths = contours.map((c, ind) => {
    const side = (at: number) => c.map((p) => [short(p[at]! - p[0]!), short(p[at + 1]! - p[1]!)])
    return { ind, ty: "sh", ix: ind + 1, ks: { a: 0, k: { i: side(2), o: side(4), v: c.map((p) => [p[0], p[1]]), c: true } }, nm: ch, hd: false }
  })
  return { ch, size: 100, style, w: width, data: paths.length ? { shapes: [{ ty: "gr", it: paths, nm: ch, np: paths.length, cix: 2, bm: 0, hd: false }] } : {}, fFamily: "Lato" }
}

/** The box around what a line paints, with its start on the baseline at 0, 0. */
export function ink(line: string, size: number, style = "Bold"): { left: number; top: number; width: number; height: number } {
  const font = new Font(`Lato:${style.toLowerCase()}`)
  const [xs, ys]: number[][] = [[], []]
  let at = 0
  for (const ch of line) {
    const { width, contours } = font.glyph(ch)
    for (const c of contours) {
      c.forEach((p, i) => {
        const q = c[(i + 1) % c.length]!
        for (let t = 0; t <= 1; t += 1 / 64) {
          const along = (k: number) => (1 - t) ** 3 * p[k]! + 3 * (1 - t) ** 2 * t * p[k + 4]! + 3 * (1 - t) * t ** 2 * q[k + 2]! + t ** 3 * q[k]!
          xs!.push(at + along(0))
          ys!.push(along(1))
        }
      })
    }
    at += width
  }
  const [left, top, right, bottom] = [Math.min(...xs!), Math.min(...ys!), Math.max(...xs!), Math.max(...ys!)].map((v) => (v * size) / 100)
  return { left: left!, top: top!, width: right! - left!, height: bottom! - top! }
}

/** Replaces the properties with expressions. */
function walk(node: any, change: (p: any) => any): any {
  if (Array.isArray(node)) return node.map((n) => walk(n, change))
  if (node === null || typeof node !== "object") return node
  if (typeof node.x === "string") return change(node)
  return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, walk(value, change)]))
}

function count(node: any): number {
  let n = 0
  walk(node, () => n++)
  return n
}

/** What is expected in each frame, as keyframes that hold. */
function frames({ expected }: any, op: number): any {
  if (typeof expected !== "function") return prop(expected)
  const k: any[] = []
  let last = ""
  for (let f = 0; f < op; f++) {
    const s = expected(f / RATE, f)
    const now = JSON.stringify(s, (_, v) => (typeof v === "number" ? round(v) : v))
    if (now !== last) k.push(typeof s?.f === "string" ? { s: JSON.parse(now), t: f } : { s: [JSON.parse(now)].flat(), t: f, h: 1 })
    last = now
  }
  return { a: 1, k }
}
