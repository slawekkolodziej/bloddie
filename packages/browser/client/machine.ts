/** State machines as files describe them, https://dotlottie.io/spec/2.0/#state-machines: reading, saying in words, and finding what makes a transition happen. */
import { Zip } from './zip.ts'

export type Value = boolean | number | string
export type Values = ReadonlyMap<string, Value>

export interface Input {
  name: string
  type: 'Boolean' | 'Numeric' | 'String' | 'Event'
  /** What it starts with. An event has none. */
  value: Value | undefined
}
export interface Guard {
  /** That of an input, or in .riv files `Wait` for a time in `to`, or `Data` of the page. */
  type: string
  input: string
  how: string
  to: unknown
}
/** A transition. */
export interface Way {
  from: string
  to: string
  /** It leads there from any state. */
  global: boolean
  guards: Guard[]
  /** Seconds it blends for. */
  blend: number
}
export interface MachineState {
  name: string
  /** What players call it, if that is not its name: in a .riv file several can be called the same. */
  says?: string
  global: boolean
  final: boolean
  animation: string
}
interface Interaction {
  type: string
  layer: string
  state: string
  actions: any[]
}
export interface Machine {
  id: string
  initial: string
  states: MachineState[]
  ways: Way[]
  inputs: Input[]
  interactions: Interaction[]
  /** The file as it is, for copies of it. */
  raw: any
  /** One of those in a .riv file. They share their inputs, and nobody can begin in another state. */
  layer?: boolean
}
export interface Machines {
  /** Of a .riv file: `all` are the layers of the machine with this name, and all of them run. */
  layered?: string
  /** Those of version 1, which nobody plays any more. */
  old: string[]
  all: Machine[]
  /** The file says that it starts with this one. */
  starts: string | undefined
  problems: string[]
  /** Frames of the animations, if states play different ones. */
  lengths: Map<string, [first: number, last: number]>
  /** The archive with a machine that begins in another state, with other inputs. */
  copy(machine: Machine, initial: string, values: Values): { bytes: ArrayBuffer; text: string }
}

const MOST_MACHINE = 4 << 20
const MOST_ANIMATION = 64 << 20
const list = (it: unknown): any[] => (Array.isArray(it) ? it.filter((one) => one && typeof one === 'object') : [])
const word = (it: unknown) => (typeof it === 'string' ? it : '')

export async function machinesOf(bytes: ArrayBuffer): Promise<Machines> {
  const zip = new Zip(bytes)
  const manifest = JSON.parse((await zip.text('manifest.json', MOST_MACHINE)) ?? '{}')
  const named = (folder: string) => zip.paths.flatMap((path) => (path.startsWith(folder) && path.endsWith('.json') ? [path.slice(folder.length, -5)] : []))
  const all: Machine[] = []
  const problems: string[] = []
  for (const id of named('s/')) {
    try {
      all.push(readMachine(id, JSON.parse((await zip.text(`s/${id}.json`, MOST_MACHINE))!)))
    } catch (error) {
      problems.push(`${id}: ${(error as Error).message}`)
    }
  }
  const starts = word(manifest.initial?.stateMachine)
  const lengths: Machines['lengths'] = new Map()
  if (new Set(all.flatMap(({ states }) => states.map(({ animation }) => animation))).size > 1) {
    for (const folder of ['a/', 'animations/']) {
      for (const id of named(folder)) {
        const { ip, op } = JSON.parse((await zip.text(`${folder}${id}.json`, MOST_ANIMATION))!)
        if (op > ip) lengths.set(id, [ip, op])
      }
    }
  }
  return {
    old: named('states/'), all, starts: all.some(({ id }) => id === starts) ? starts : undefined, problems, lengths,
    copy(machine, initial, values) {
      const inputs = list(machine.raw.inputs).map((it) => (values.has(it.name) ? { ...it, value: values.get(it.name) } : it))
      const text = JSON.stringify({ ...machine.raw, initial, inputs })
      return { bytes: zip.with(`s/${machine.id}.json`, text), text }
    },
  }
}

function readMachine(id: string, raw: any): Machine {
  const states = list(raw.states).filter(({ name, type }) => typeof name === 'string' && (type === 'PlaybackState' || type === 'GlobalState'))
  const usual: Record<string, Value> = { Boolean: false, Numeric: 0, String: '' }
  return {
    id, raw, initial: word(raw.initial),
    states: states.map(({ name, type, final, animation }) => ({ name, global: type === 'GlobalState', final: !!final, animation: word(animation) })),
    ways: states.flatMap(({ name, type, transitions }) => list(transitions).map((it) => ({
      from: name, to: word(it.toState), global: type === 'GlobalState', blend: it.type === 'Tweened' ? Number(it.duration) || 0 : 0,
      guards: list(it.guards).map((one) => ({ type: word(one.type), input: word(one.inputName), how: word(one.conditionType), to: one.compareTo })),
    }))),
    inputs: list(raw.inputs).filter(({ name, type }) => typeof name === 'string' && (type === 'Event' || Object.hasOwn(usual, type))).map(({ name, type, value }) => ({ name, type, value: value ?? usual[type] })),
    interactions: list(raw.interactions).map((it) => ({ type: word(it.type), layer: word(it.layerName), state: word(it.stateName), actions: list(it.actions) })),
  }
}

export const valuesOf = ({ inputs }: Machine) => new Map(inputs.flatMap(({ name, value }) => (value === undefined ? [] : [[name, value] as [string, Value]])))

// In words.

export const quoted = (name: string) => `“${name}”`
export const shown = (value: unknown) => (typeof value === 'string' ? (value[0] === '$' ? value.slice(1) : quoted(value)) : typeof value === 'number' ? `${+value.toFixed(3)}` : `${value}`)
const SIGNS: Record<string, string> = { Equal: '=', NotEqual: '≠', GreaterThan: '>', GreaterThanOrEqual: '≥', LessThan: '<', LessThanOrEqual: '≤' }
const TIME = '@elapsedTime'

function guardIn({ type, input, how, to }: Guard): string {
  if (type === 'Wait') return `${to}`
  if (type === 'Data') return 'the data of the page says so'
  if (type === 'Event') return `${quoted(input)} is fired`
  if (input === TIME && how.startsWith('Greater')) return `${typeof to === 'number' ? to : shown(to)} s have passed`
  if (type === 'Boolean' && typeof to === 'boolean') return `${input} = ${how === 'NotEqual' ? !to : to}`
  return `${input === TIME ? 'seconds' : input} ${SIGNS[how] ?? how} ${shown(to)}`
}

export const wayIn = ({ guards, blend }: Way) => `${guards.map(guardIn).join(' and ') || 'at once'}${blend ? `, blends for ${blend} s` : ''}`

const CUES: Record<string, (where: string) => string> = {
  Click: (it) => `a click on ${it}`, PointerDown: (it) => `pressing ${it}`, PointerUp: (it) => `letting go of ${it}`, PointerMove: (it) => `moving over ${it}`,
  PointerEnter: (it) => `coming to ${it}`, PointerExit: (it) => `leaving ${it}`,
}
const cueIn = ({ type, layer, state }: Interaction) =>
  type === 'OnComplete' ? `the end of ${quoted(state)}` : type === 'OnLoopComplete' ? `the end of a loop of ${quoted(state)}` : (CUES[type]?.(layer ? `layer ${quoted(layer)}` : 'the picture') ?? type)

function actionIn(it: any): string {
  const [name, value] = [word(it.inputName), it.value]
  switch (it.type) {
    case 'Fire': return `fires ${quoted(name)}`
    case 'Toggle': return `switches ${name}`
    case 'Reset': return `resets ${name}`
    case 'Increment': return `${name} + ${shown(value ?? 1)}`
    case 'Decrement': return `${name} − ${shown(value ?? 1)}`
    case 'Multiply': return `${name} × ${shown(value)}`
    case 'SetBoolean': case 'SetNumeric': case 'SetString': return `${name} = ${shown(value)}`
    case 'SetRandom': return `${name} = a random number`
    case 'OpenUrl': return `wants to open ${word(it.url)}`
    case 'SetTheme': return `theme ${shown(value)}`
    case 'SetFrame': return `goes to frame ${shown(value)}`
    case 'SetProgress': return `goes to ${shown(value)} %`
    case 'FireCustomEvent': return `tells the page ${shown(value)}`
    default: return `${it.type} ${name}`
  }
}

/** What the file reacts to, those with the same cause and effect together. */
export function reactions({ interactions }: Machine): string[] {
  return [...new Set(interactions.filter(({ actions }) => actions.length).map((it) => `${cueIn(it)}: ${it.actions.map(actionIn).join(', ')}`))].map((it) => it[0]!.toUpperCase() + it.slice(1))
}

/** What of its own a transition waits for: the end of an animation or the pointer. */
export function causes({ interactions }: Machine, { from, global, guards }: Way): string {
  const wanted = new Set(guards.map(({ input }) => input))
  const some = interactions.filter(({ type, state, actions }) => (!/^On/.test(type) || global || state === from) && actions.some(({ inputName }) => wanted.has(inputName)))
  const [first, ...rest] = [...new Set(some.map(cueIn))]
  return first ? `by ${first}${rest.length === 1 ? ` or ${rest[0]}` : rest.length ? ` or ${rest.length} others` : ''}` : ''
}

// Finding where it is.

export interface Place {
  state: string | undefined
  /** The state that it blends into. */
  next: string | undefined
}

/**
 * The layer that has gone somewhere, and its state there. Players only say what the state is called, and several layers can have one of that
 * name. So it is the one that gets there with the fewest transitions, which can be several at once.
 */
export function goneTo(layers: readonly Machine[], places: ReadonlyMap<Machine, Place>, says: string, from?: string): [layer: Machine, state: string] | undefined {
  let best: [Machine, string] | undefined
  let fewest = Infinity
  for (const layer of layers) {
    const said = new Map(layer.states.map((it) => [it.name, it.says ?? it.name]))
    const { state, next } = places.get(layer)!
    if (next !== undefined && from === undefined && said.get(next) === says) return [layer, next]
    const now = next ?? state ?? layer.initial
    if (from !== undefined && said.get(now) !== from) continue
    const seen = new Map([[now, 0]])
    const queue = [now]
    for (const name of queue) {
      for (const { from, to, global } of layer.ways) {
        if (!global && from !== name) continue
        const many = seen.get(name)! + 1
        if (said.get(to) === says && many < fewest) [best, fewest] = [[layer, to], many]
        if (seen.has(to)) continue
        seen.set(to, many)
        queue.push(to)
      }
    }
  }
  return best
}

// Making it happen.

export interface Plan {
  sets: [name: string, value: Value][]
  fires: string[]
  /** What nobody can do for it. */
  waits: string | undefined
}

const compares: Record<string, (a: any, b: any) => boolean> = {
  Equal: (a, b) => a === b, NotEqual: (a, b) => a !== b, GreaterThan: (a, b) => a > b, GreaterThanOrEqual: (a, b) => a >= b, LessThan: (a, b) => a < b, LessThanOrEqual: (a, b) => a <= b,
}

/** What it takes for all guards to hold, or why they cannot. */
export function planOf({ guards }: Way, { inputs, layer }: Machine, values: Values): Plan | string {
  const plan: Plan = { sets: [], fires: [], waits: undefined }
  const now = new Map(values)
  const other = (to: unknown) => (typeof to === 'string' && to[0] === '$' ? now.get(to.slice(1)) : to)
  const holds = ({ input, how, to }: Guard, value: Value | undefined) => compares[how]?.(value, other(to)) ?? false
  for (const { type, input } of guards) {
    if (input === TIME || type === 'Wait') continue
    if (type === 'Data') return 'It asks for the data of the page, which cannot be set here.'
    if (!inputs.some((it) => it.name === input && it.type === type)) return `It asks for the ${type.toLowerCase()} input ${quoted(input)}, which the machine does not have.`
    if (type !== 'Event') continue
    if (plan.fires.includes(input)) continue
    if (plan.fires.length && !layer) return `It needs ${quoted(plan.fires[0]!)} and ${quoted(input)} at the same moment, and there is only ever one event.`
    plan.fires.push(input)
  }
  for (const name of new Set(guards.filter(({ type, input }) => !['Event', 'Wait'].includes(type) && input !== TIME).map(({ input }) => input))) {
    const own = guards.filter(({ type, input }) => type !== 'Event' && input === name)
    const fits = (value: Value | undefined) => own.every((it) => holds(it, value))
    const value = now.get(name)
    if (fits(value)) continue
    const marks = own.map(({ to }) => other(to)).filter((it) => it !== undefined) as Value[]
    const numbers = marks.filter((it) => typeof it === 'number').sort((a, b) => a - b)
    const tries: Value[] = typeof value === 'number' ? [...numbers.flatMap((it, i) => [it, it + 1, it - 1, (it + (numbers[i + 1] ?? it)) / 2])] : typeof value === 'boolean' ? [true, false] : [...marks, '', 'other']
    const found = tries.find(fits)
    if (found === undefined) return `No value of ${name} fits ${own.map(guardIn).join(' and ')}.`
    now.set(name, found)
    plan.sets.push([name, found])
  }
  const time = guards.find(({ type, input }) => input === TIME || type === 'Wait')
  if (time) plan.waits = guardIn(time)
  return plan
}
