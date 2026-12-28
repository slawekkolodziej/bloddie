/**
 * What is in a .riv file: a header, and one object after the other. Everything about them is a number, so this knows the numbers that it
 * needs, and takes how each property is stored from blood/rive.
 */
import type { Guard, Input, Machine, Values, Way } from './machine.ts'

/** Two bits for each property: a whole number, bytes, a float or a color. Takes the text of blood/rive/tables.blood. */
export const kindsOf = (tables: string) => [.../\bKINDS\b[^=]*= \[([^\]]*)\]/.exec(tables)![1]!.matchAll(/0x\w+/g)].map(Number)

export const ARTBOARD = 1
export const ANIMATION = 31
export const MACHINE = 53
const [ANY, ENTRY, EXIT] = [62, 63, 64]
/** What players call these. */
const SAYS: Record<number, string> = { [ANY]: 'any', [ENTRY]: 'entry', [EXIT]: 'exit' }

type Has = Record<number, number | string>
/** Where an object ends, before its last byte, and where the values of its properties are. */
interface Place { end: number; values: Map<number, [from: number, to: number]> }

/** The version, and all objects in their order: what type each is, and its properties. */
export function open(bytes: Uint8Array, kinds: readonly number[]): { version: string; objects: Generator<[type: number, has: Has, place: Place]> } {
  const text = (from: number, to: number) => new TextDecoder().decode(bytes.subarray(from, to))
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length)
  if (text(0, 4) !== 'RIVE') throw new Error('it is not a .riv file')
  let at = 4
  const number = () => {
    let sum = 0
    for (let unit = 1; ; unit *= 128) {
      const byte = bytes[at++]
      if (byte === undefined) throw new Error('it ends too early')
      sum += (byte & 127) * unit
      if (byte < 128) return sum
    }
  }
  const version = `${number()}.${number()}`
  number()
  // How newer properties are stored, for readers that do not know them.
  const newer = new Map<number, number>()
  const keys: number[] = []
  for (let key; (key = number()); ) keys.push(key)
  for (let i = 0; i < keys.length; i++) newer.set(keys[i]!, (bytes[at + (i >> 2) * 4]! >> ((i & 3) * 2)) & 3)
  at += Math.ceil(keys.length / 4) * 4

  function* objects(): Generator<[number, Has, Place]> {
    while (at < bytes.length) {
      const type = number()
      const has: Has = {}
      const values: Place['values'] = new Map()
      for (let key; (key = number()); ) {
        const kind = newer.get(key) ?? ((kinds[key >> 4] ?? 0) >>> ((key & 15) * 2)) & 3
        const from = at
        if (kind === 0) has[key] = number()
        else if (kind === 1) {
          const length = number()
          has[key] = text(at, at + Math.min(length, 1000))
          at += length
        } else {
          if (kind === 2 && at + 4 <= bytes.length) has[key] = view.getFloat32(at, true)
          at += 4
        }
        if (at > bytes.length) throw new Error('it ends too early')
        values.set(key, [from, at])
      }
      yield [type, has, { end: at - 1, values }]
    }
  }
  return { version, objects: objects() }
}

/** What the pointer does, and how numbers are compared, by their numbers in the file. */
const CUES = ['PointerEnter', 'PointerExit', 'PointerDown', 'PointerUp', 'PointerMove', 'An event', 'Click']
const SIGNS = ['Equal', 'NotEqual', 'LessThanOrEqual', 'GreaterThanOrEqual', 'LessThan', 'GreaterThan']

/** The state machine of a .riv file. */
export interface Layers {
  name: string
  layers: Machine[]
  /** All machines of the artboard. */
  names: string[]
  /** The file with a layer that begins in another state, and with other inputs. */
  copy(layer: number, state: string, values: Values): ArrayBuffer
}

/** The machine that the first artboard starts with, or the one with this name. Its layers run at the same time, and each has states of its own, so each is a `Machine`. */
export function layersOf(bytes: Uint8Array, kinds: readonly number[], wanted?: string): Layers | undefined {
  interface Link { to: number; blend: number; guards: Guard[] }
  interface One { type: number; anim: number; links: Link[] }
  interface Raw { name: string; inputs: Input[]; places: Place[]; layers: { name: string; states: One[]; starts: [from: number, to: number][] }[]; listeners: { target: number; cues: number[]; actions: object[] }[] }
  const machines: Raw[] = []
  const [parts, clips]: [string[], string[]] = [[], []]
  let [boards, start] = [0, 0]
  for (const [type, has, place] of open(bytes, kinds).objects) {
    const n = (key: number, usual = -1) => Number(has[key] ?? usual)
    if (type === ARTBOARD && ++boards === 1) start = n(236, 0)
    if (boards > 1) break
    if (!boards) continue
    if (type === ANIMATION) clips.push(String(has[55] ?? ''))
    if (type === MACHINE) machines.push({ name: String(has[55] ?? ''), inputs: [], places: [], layers: [], listeners: [] })
    const machine = machines.at(-1)
    if (!machine) {
      if (!clips.length) parts.push(String(has[4] ?? ''))
      continue
    }
    const { inputs, layers, listeners } = machine
    const states = layers.at(-1)?.states
    const links = states?.at(-1)?.links
    const guards = links?.at(-1)?.guards
    const named = String(has[138] ?? '')
    const input = (key: number) => inputs[n(key)]?.name ?? ''
    if (type === 56 || type === 58 || type === 59) machine.places.push(place)
    switch (type) {
      case 56: inputs.push({ name: named, type: 'Numeric', value: n(140, 0) }); break
      case 58: inputs.push({ name: named, type: 'Event', value: undefined }); break
      case 59: inputs.push({ name: named, type: 'Boolean', value: n(141, 0) === 1 }); break
      case 57: layers.push({ name: named, states: [], starts: [] }); break
      case 61: case ANY: case ENTRY: case EXIT: case 73: case 76: case 528: states?.push({ type, anim: n(149), links: [] }); break
      case 65: case 78: {
        const flags = n(152, 0)
        const to = place.values.get(151)
        if (to && states?.at(-1)?.type === ENTRY) layers.at(-1)!.starts.push(to)
        // One that is turned off keeps its place, as what follows belongs to it.
        links?.push({ to: flags & 1 ? -1 : n(151), blend: flags & 2 ? 0 : n(158, 0) / 1000, guards: flags & 4 ? [{ type: 'Wait', input: '', how: '', to: flags & 8 ? `${n(160, 0)}% of it has played` : `${n(160, 0) / 1000} s of it have played` }] : [] })
        break
      }
      case 68: guards?.push({ type: 'Event', input: input(155), how: '', to: undefined }); break
      case 70: guards?.push({ type: 'Numeric', input: input(155), how: SIGNS[n(156, 0)] ?? '', to: n(157, 0) }); break
      case 71: guards?.push({ type: 'Boolean', input: input(155), how: 'Equal', to: n(156, 0) === 0 }); break
      case 482: guards?.push({ type: 'Data', input: '', how: '', to: undefined }); break
      case 114: case 654: listeners.push({ target: n(224), cues: type === 114 ? [n(225, 0)] : [], actions: [] }); break
      case 658: case 659: case 155: listeners.at(-1)?.cues.push(n(965, 0)); break
      case 115: case 117: case 118: {
        // Newer files have some that belong to a state or a transition.
        if ((n(980, 0) >> 1) & 3) break
        const value = n(228, 1)
        listeners.at(-1)?.actions.push({ inputName: input(227), ...(type === 115 ? { type: 'Fire' } : type === 118 ? { type: 'SetNumeric', value: n(229, 0) } : value === 2 ? { type: 'Toggle' } : { type: 'SetBoolean', value: value === 1 }) })
      }
    }
  }
  const machine = wanted === undefined ? (machines[start] ?? machines[0]) : machines.find(({ name }) => name === wanted)
  if (!machine) return
  const interactions = machine.listeners.flatMap(({ target, cues, actions }) => cues.map((cue) => ({ type: CUES[cue] ?? 'Something', layer: parts[target] ?? '', state: '', actions })))
  const layers = machine.layers.map(({ name, states }, i) => {
    const seen = new Map<string, number>()
    const all = states.map(({ type, anim }) => {
      const says = SAYS[type] ?? (type === 61 ? (clips[anim] ?? '') : 'blend')
      const many = (seen.get(says) ?? 0) + 1
      seen.set(says, many)
      return { name: `${says || 'no animation'}${many > 1 ? ` (${many})` : ''}`, says, global: type === ANY, final: type === EXIT, animation: '' }
    })
    const ways = states.flatMap(({ links }, from) => links.flatMap(({ to, ...rest }): Way[] => (all[to] ? [{ from: all[from]!.name, to: all[to]!.name, global: all[from]!.global, ...rest }] : [])))
    // Editors put these into every layer.
    const used = all.filter((it, i) => ![ANY, EXIT].includes(states[i]!.type) || ways.some(({ from, to }) => from === it.name || to === it.name))
    const own: Machine = { id: name || `Layer ${i + 1}`, initial: 'entry', states: used, ways, inputs: machine.inputs, interactions, raw: undefined, layer: true }
    return { own, order: all.map(({ name }) => name) }
  })
  return {
    name: machine.name, names: machines.map(({ name }) => name), layers: layers.map(({ own }) => own),
    copy(layer, state, values) {
      // Whatever leads out of the entry leads there.
      const edits = machine.layers[layer]!.starts.map(([from, to]) => ({ from, to, by: number(layers[layer]!.order.indexOf(state)) }))
      machine.inputs.forEach(({ name, value: old, type }, i) => {
        const value = values.get(name)
        if (value === undefined || value === old) return
        const key = type === 'Numeric' ? 140 : 141
        const by = type === 'Numeric' ? [...new Uint8Array(new Float32Array([value as number]).buffer)] : [+(value as boolean)]
        const { end, values: places } = machine.places[i]!
        const [from, to] = places.get(key) ?? [end, end]
        edits.push({ from, to, by: places.has(key) ? by : [...number(key), ...by] })
      })
      const out = new Uint8Array(edits.reduce((sum, { from, to, by }) => sum + by.length - (to - from), bytes.length))
      let [at, end] = [0, 0]
      for (const { from, to, by } of [...edits.sort((a, b) => a.from - b.from), { from: bytes.length, to: 0, by: [] }]) {
        out.set(bytes.subarray(at, from), end)
        out.set(by, (end += from - at))
        end += by.length
        at = to
      }
      return out.buffer
    },
  }
}

/** As the file has whole numbers. */
function number(value: number): number[] {
  const out: number[] = []
  for (; value > 127; value = Math.floor(value / 128)) out.push((value & 127) | 128)
  return [...out, value]
}
