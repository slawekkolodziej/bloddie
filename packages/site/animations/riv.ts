/**
 * Writes .riv files, by the description that Rive publishes: https://rive.app/docs/runtimes/advanced-topic/format. A header, a table of
 * how each property is stored, and then objects in a flat list. An object's number is its place in the artboard, and what was added
 * first is painted last, on top of everything after it.
 */
import { type Ease, outlines, type Point } from './lottie.ts'

type Kind = 'whole' | 'yes' | 'text' | 'real' | 'color'
type Fields = Record<string, readonly [number, Kind]>
const placed = { alpha: [18, 'real'], turn: [15, 'real'], sx: [16, 'real'], sy: [17, 'real'] } as const satisfies Fields
const node = { ...placed, x: [13, 'real'], y: [14, 'real'] } as const satisfies Fields
const point = { x: [24, 'real'], y: [25, 'real'] } as const satisfies Fields
const figure = { ...node, width: [20, 'real'], height: [21, 'real'] } as const satisfies Fields
const held = { strength: [172, 'real'], target: [173, 'whole'] } as const satisfies Fields
const copies = { ...held, from: [179, 'whole'], to: [180, 'whole'], byX: [182, 'real'], onTop: [188, 'yes'], copyX: [189, 'yes'], limits: [195, 'whole'], hasLeast: [190, 'yes'], hasMost: [191, 'yes'], least: [183, 'real'], most: [184, 'real'] } as const satisfies Fields
const bind = { alongX: [96, 'real'], bindX: [100, 'real'], bindY: [101, 'real'] } as const satisfies Fields
const listed = { input: [227, 'whole'], flags: [980, 'whole'] } as const satisfies Fields

/** What there is, with its number and those of its properties. Only what our files use. */
const TYPES = {
  Backboard: [23, {}],
  Artboard: [1, { name: [4, 'text'], width: [7, 'real'], height: [8, 'real'], clip: [196, 'yes'], machine: [236, 'whole'] }],
  Node: [2, node],
  Shape: [3, node],
  Path: [16, { ...node, closed: [32, 'yes'] }],
  Box: [7, figure],
  Ellipse: [4, figure],
  Corner: [5, point],
  Even: [35, { ...point, turn: [82, 'real'], far: [83, 'real'] }],
  Smooth: [34, { ...point, turn: [79, 'real'], back: [80, 'real'], ahead: [81, 'real'] }],
  Bent: [6, { ...point, backTurn: [84, 'real'], back: [85, 'real'], aheadTurn: [86, 'real'], ahead: [87, 'real'] }],
  Fill: [20, {}],
  Stroke: [24, { width: [47, 'real'], cap: [48, 'whole'], join: [49, 'whole'] }],
  Color: [18, { color: [37, 'color'] }],
  Dashes: [506, { shift: [690, 'real'] }],
  Dash: [507, { long: [692, 'real'] }],
  Bone: [41, { ...placed, x: [90, 'real'], y: [91, 'real'], long: [89, 'real'] }],
  Skin: [43, {}],
  Tendon: [44, { bone: [95, 'whole'], ...bind }],
  Weight: [45, { much: [102, 'whole'], which: [103, 'whole'] }],
  CurveWeight: [46, { much: [102, 'whole'], which: [103, 'whole'], backMuch: [110, 'whole'], backWhich: [111, 'whole'], aheadMuch: [112, 'whole'], aheadWhich: [113, 'whole'] }],
  /** Constraints: to where something else is, how it is turned, how far it is at most, and a bone that points to it. */
  Moved: [87, { ...copies, byY: [185, 'real'], copyY: [192, 'yes'], hasLeastY: [193, 'yes'], leastY: [186, 'real'], hasMostY: [194, 'yes'], mostY: [187, 'real'] }],
  Turned: [89, copies],
  Near: [82, { ...held, far: [177, 'real'] }],
  Points: [81, held],
  Event: [128, { name: [4, 'text'] }],
  /** What is not inside of the source is not seen of its parent. */
  Clip: [42, { source: [92, 'whole'] }],
  Curve: [28, { ax: [63, 'real'], ay: [64, 'real'], bx: [65, 'real'], by: [66, 'real'] }],
  Animation: [31, { name: [55, 'text'], fps: [56, 'whole'], frames: [57, 'whole'], speed: [58, 'real'], loop: [59, 'whole'] }],
  Keyed: [25, { object: [51, 'whole'] }],
  Track: [26, { property: [53, 'whole'] }],
  Key: [30, { frame: [67, 'whole'], how: [68, 'whole'], ease: [69, 'whole'], value: [70, 'real'] }],
  ColorKey: [37, { frame: [67, 'whole'], how: [68, 'whole'], ease: [69, 'whole'], value: [88, 'color'] }],
  Machine: [53, { name: [55, 'text'] }],
  Number: [56, { name: [138, 'text'], value: [140, 'real'] }],
  Flag: [59, { name: [138, 'text'], value: [141, 'yes'] }],
  Trigger: [58, { name: [138, 'text'] }],
  Layer: [57, { name: [138, 'text'] }],
  Any: [62, {}],
  Entry: [63, {}],
  Exit: [64, {}],
  State: [61, { animation: [149, 'whole'], speed: [292, 'real'] }],
  Link: [65, { to: [151, 'whole'], flags: [152, 'whole'], ms: [158, 'whole'], exit: [160, 'whole'], how: [349, 'whole'], ease: [350, 'whole'] }],
  IfNumber: [70, { input: [155, 'whole'], is: [156, 'whole'], value: [157, 'real'] }],
  IfFlag: [71, { input: [155, 'whole'], is: [156, 'whole'] }],
  IfFired: [68, { input: [155, 'whole'] }],
  Listener: [654, { target: [224, 'whole'] }],
  Hears: [658, { what: [965, 'whole'] }],
  SetNumber: [118, { ...listed, value: [229, 'real'] }],
  SetFlag: [117, { ...listed, value: [228, 'whole'] }],
  Fire: [115, listed],
  Tell: [169, { event: [392, 'whole'] }],
  Align: [126, { target: [240, 'whole'], flags: [980, 'whole'] }],
} as const satisfies Record<string, readonly [number, Fields]>
type Types = typeof TYPES
export type Type = keyof Types
type Value = number | string | boolean | Thing
export type Props<T extends Type> = { [K in keyof Types[T][1]]?: Value }
/** An object of the artboard, which others can name before it has a number. */
export interface Thing<T extends Type = Type> { type: T; props: Record<string, Value | undefined>; up?: Thing; id?: number }

class Bytes {
  all: number[] = []
  whole(n: number) { do { const low = n % 128; n = Math.floor(n / 128); this.all.push(n ? low | 128 : low) } while (n) }
  word(n: number) { this.all.push(n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255) }
  real(x: number) { this.all.push(...new Uint8Array(new Float32Array([x]).buffer)) }
  text(s: string) { const all = new TextEncoder().encode(s); this.whole(all.length); this.all.push(...all) }
}
const STORED: Record<Kind, number> = { whole: 0, yes: 0, text: 1, real: 2, color: 3 }
const DEGREE = Math.PI / 180
/** What is not 0 if a file says nothing. Everything else is, and is left out. */
const FULL = new Set(['sx', 'sy', 'alpha', 'strength', 'byX', 'byY', 'far', 'ax', 'bx', 'by', 'frames', 'fps', 'speed', 'machine', 'to', 'input', 'object', 'animation'])

export type Key<T = number> = [frame: number, value: T, ease?: Ease]
/** Something that an animation moves: a thing, one of its properties, and the keys. Angles are in degrees, as everywhere in here. */
export type Track = [thing: Thing, property: string, keys: Key<number | string>[] | number | string]
export type Test = [input: string, is?: '=' | '!' | '<' | '>', value?: number | boolean]
export interface Link { to: string; when?: Test[]; ms?: number; ease?: Ease; /** Waits until so many milliseconds of the state have gone by, or all of it. */ after?: number | 'end'; /** Can itself be interrupted. */ early?: boolean }
export type Act = { set: string; to: number | boolean } | { fire: string } | { align: Thing } | { /** An event, and only of states. */ tell: Thing<'Event'> }
export interface State { name: string; animation?: string; speed?: number; acts?: Act[]; links: Link[] }

/** Flags of links, in the format. */
const WAITS = 4, PERCENT = 8, EARLY = 32
/** What listeners hear. */
export const HEARS = { enter: 0, exit: 1, down: 2, up: 3, move: 4, click: 6 } as const

export class Riv {
  private things: Thing[] = []
  private eases = new Map<string, Thing<'Curve'>>()
  private animations: { name: string; frames: number; loop: boolean; tracks: Track[] }[] = []
  private inputs: { name: string; value: number | boolean | 'trigger' }[] = []
  private layers: { name: string; states: State[]; anywhere: Link[] }[] = []
  private listeners: { target: Thing; hears: (keyof typeof HEARS)[]; acts: Act[] }[] = []

  private name: string
  private size: Point
  constructor(name: string, size: Point) { this.name = name; this.size = size }

  add<T extends Type>(type: T, up?: Thing, props: Props<T> = {}): Thing<T> {
    const thing: Thing<T> = { type, props: props as Thing['props'], up }
    this.things.push(thing)
    return thing
  }
  paint(shape: Thing, { fill, stroke, width = 3, cap = 1 }: { fill?: string; stroke?: string; width?: number; cap?: 0 | 1 }) {
    const paint = fill ? this.add('Fill', shape) : this.add('Stroke', shape, { width, ...(cap && { cap }), join: 1 })
    this.add('Color', paint, { color: fill ?? stroke! })
    return paint
  }
  /** A path in SVG's words. `skin` makes every point follow bones. */
  path(shape: Thing, d: string, skin?: (path: Thing, vertex: Thing, points: Point[]) => void) {
    return outlines(d).map(({ c, v, i, o }) => {
      const path = this.add('Path', shape, c ? { closed: true } : {})
      v.forEach(([x, y], k) => {
        const back = i[k]!, ahead = o[k]!, [b, a] = [Math.hypot(...back), Math.hypot(...ahead)]
        const angle = ([x, y]: Point) => Math.atan2(y, x), at = { x: short(x), y: short(y) }
        let vertex: Thing
        if (a < 0.01 && b < 0.01) vertex = this.add('Corner', path, at)
        else {
          const straight = a > 0.01 && b > 0.01 && Math.abs(Math.sin(angle(ahead) - angle(back))) < 0.01 && Math.cos(angle(ahead) - angle(back)) < 0
          const turn = angle(ahead) / DEGREE
          vertex = straight ? (Math.abs(a - b) < 0.05 ? this.add('Even', path, { ...at, turn, far: short(a) }) : this.add('Smooth', path, { ...at, turn, back: short(b), ahead: short(a) }))
            : this.add('Bent', path, { ...at, backTurn: angle(back) / DEGREE, back: short(b), aheadTurn: turn, ahead: short(a) })
        }
        skin?.(path, vertex, vertex.type === 'Corner' ? [[x, y]] : [[x, y], [x + back[0], y + back[1]], [x + ahead[0], y + ahead[1]]])
      })
      return path
    })
  }

  animation(name: string, frames: number, tracks: Track[], loop = false) { this.animations.push({ name, frames, loop, tracks }) }
  input(name: string, value: number | boolean | 'trigger') { this.inputs.push({ name, value }) }
  layer(name: string, states: State[], anywhere: Link[] = []) { this.layers.push({ name, states, anywhere }) }
  listen(target: Thing, hears: (keyof typeof HEARS)[], ...acts: Act[]) { this.listeners.push({ target, hears, acts }) }

  write(machine: string) {
    const out: { type: Type; props: Thing['props'] }[] = []
    const put = <T extends Type>(type: T, props: Props<T> = {}) => out.push({ type, props: props as Thing['props'] })
    const ease = (by: Ease = [0.5, 0, 0.5, 1]): Props<'Key'> => {
      if (by === 'hold') return {}
      if (by.join() === '0,0,1,1') return { how: 1 }
      const id = by.join()
      if (!this.eases.has(id)) this.eases.set(id, this.add('Curve', undefined, { ax: by[0], ay: by[1], bx: by[2], by: by[3] }))
      return { how: 2, ease: this.eases.get(id)! }
    }
    const index = (all: { name: string }[], name: string) => { const i = all.findIndex((it) => it.name === name); if (i < 0) throw new Error(`There is no ${name}`); return i }

    for (const { name, frames, loop, tracks } of this.animations) {
      put('Animation', { name, ...(frames !== 60 && { frames }), ...(loop && { loop: 1 }) })
      const by = new Map<Thing, Track[]>()
      for (const track of tracks) by.set(track[0], [...(by.get(track[0]) ?? []), track])
      for (const [thing, all] of by) {
        put('Keyed', { object: thing })
        for (const [, property, value] of all) {
          const field = (TYPES[thing.type][1] as Fields)[property]
          if (!field) throw new Error(`${name}: a ${thing.type} has no ${property}`)
          put('Track', { property: field[0] })
          const keys: Key<number | string>[] = Array.isArray(value) ? value : [[0, value]]
          keys.forEach(([frame, value, e], i) => {
            if (i && frame <= keys[i - 1]![0]) throw new Error(`${name}: ${property} has two keys at ${frame}`)
            const how = i < keys.length - 1 ? ease(e) : {}
            const props = { ...(frame && { frame }), ...how, value: typeof value === 'number' && property === 'turn' ? value * DEGREE : value }
            if (field[1] === 'color') put('ColorKey', props); else put('Key', props)
          })
        }
      }
    }
    put('Machine', { name: machine })
    for (const { name, value } of this.inputs) value === 'trigger' ? put('Trigger', { name }) : typeof value === 'boolean' ? put('Flag', { name, ...(value && { value }) }) : put('Number', { name, ...(value && { value }) })
    /** `of`: 0 for a listener, 1 for a link, 2 for a state. */
    const act = (it: Act, of: 0 | 1 | 2) => {
      const flags = of ? { flags: of << 1 } : {}
      if ('align' in it) { put('Align', { target: it.align, ...flags }); return }
      if ('tell' in it) { put('Tell', { event: it.tell }); return }
      const input = index(this.inputs, 'set' in it ? it.set : it.fire)
      if ('fire' in it) put('Fire', { input, ...flags }); else if (typeof it.to === 'boolean') put('SetFlag', { input, ...(!it.to && { value: 0 }), ...flags }); else put('SetNumber', { input, ...(it.to && { value: it.to }), ...flags })
    }
    for (const { name, states, anywhere } of this.layers) {
      put('Layer', { name })
      const link = ({ to, when = [], ms = 0, ease: by, after, early }: Link) => {
        const flags = (after === undefined ? 0 : after === 'end' ? WAITS | PERCENT : WAITS) | (early ? EARLY : 0)
        put('Link', { to: index(states, to), ...(flags && { flags }), ...(ms && { ms }), ...(after !== undefined && { exit: after === 'end' ? 100 : after }), ...(by && ms && ease(by)) })
        for (const [name, is = '=', value = true] of when) {
          const input = index(this.inputs, name), kind = this.inputs[input]!.value
          // For flags, being the same as `true` is what the format has: so false is another one.
          if (kind === 'trigger') put('IfFired', { input })
          else if (typeof kind === 'boolean') put('IfFlag', { input, ...((is === '=') !== value && { is: 1 }) })
          else put('IfNumber', { input, ...(is !== '=' && { is: { '!': 1, '<': 4, '>': 5 }[is] }), ...(value && { value: Number(value) }) })
        }
      }
      for (const { animation, speed, acts = [], links } of states) {
        put('State', { ...(animation && { animation: index(this.animations, animation) }), ...(speed && { speed }) })
        for (const it of acts) act(it, 2)
        links.forEach(link)
      }
      put('Any')
      anywhere.forEach(link)
      put('Entry')
      put('Link', { to: 0 })
      put('Exit')
    }
    for (const { target, hears, acts } of this.listeners) {
      put('Listener', { target })
      for (const it of hears) put('Hears', { ...(HEARS[it] && { what: HEARS[it] }) })
      for (const it of acts) act(it, 0)
    }

    // Now all are there, curves too, and get their numbers.
    this.things.forEach((it, i) => (it.id = i + 1))
    const [width, height] = this.size
    const all = [{ type: 'Backboard' as Type, props: {} }, { type: 'Artboard' as Type, props: { name: this.name, width, height, clip: true, machine: 0 } }, ...this.things, ...out]
    const body = new Bytes(), used = new Map<number, number>()
    for (const it of all) {
      const [type, fields] = TYPES[it.type] as readonly [number, Fields]
      body.whole(type)
      const put = (key: number, kind: Kind, value: Value) => {
        used.set(key, STORED[kind])
        body.whole(key)
        if (typeof value === 'object') { if (!value.id) throw new Error(`A ${value.type} is not in the file`); body.whole(value.id) }
        else if (kind === 'text') body.text(value as string)
        else if (kind === 'real') body.real(value as number)
        else if (kind === 'color') body.word((0xff000000 | parseInt((value as string).slice(1), 16)) >>> 0)
        else body.whole(Number(value))
      }
      const up = (it as Thing).up
      if (up) put(5, 'whole', up)
      for (const [name, value] of Object.entries(it.props)) {
        if (value === undefined || (value === 0 && !FULL.has(name) && it.type !== 'SetFlag')) continue
        const field = fields[name]
        if (!field) throw new Error(`A ${it.type} has no ${name}`)
        put(field[0], field[1], name.toLowerCase().endsWith('turn') && it.type !== 'Turned' ? (value as number) * DEGREE : value)
      }
      body.whole(0)
    }
    const file = new Bytes()
    file.all.push(...'RIVE'.split('').map((c) => c.charCodeAt(0)))
    file.whole(7); file.whole(0); file.whole(0)
    const keys = [...used.keys()].sort((a, b) => a - b)
    for (const key of keys) file.whole(key)
    file.whole(0)
    for (let i = 0; i < keys.length; i += 4) file.word(keys.slice(i, i + 4).reduce((n, key, k) => n | (used.get(key)! << (k * 2)), 0))
    return Uint8Array.from([...file.all, ...body.all])
  }
}
const short = (n: number) => Math.round(n * 100) / 100 + 0
