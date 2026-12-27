/** Everything that a view is made of, in the URL, so that it can be sent to somebody. Hold-out files never are. */
import { formatFor, PLAYERS, type PlayerName } from './players.ts'
import { FORMATS, VERDICTS, type Format, type Verdict } from './data.ts'

export const SORTS = { name: 'Name', large: 'Largest first', small: 'Smallest first', layers: 'Most layers first', simple: 'Fewest layers first', long: 'Longest first', shuffle: 'Shuffled' } as const
export type Sort = keyof typeof SORTS
export const CELLS = { s: 'Small', m: 'Medium', l: 'Large' } as const
export const BACKGROUNDS = { page: 'As the page', light: 'Light', dark: 'Dark', checker: 'Checkered' } as const
export const SIZES = { fit: 'Fit', '1': '100%', '64': '64 px', '200': '200 px', '400': '400 px', '800': '800 px' } as const
export const SPEEDS = [0.1, 0.25, 0.5, 1, 2, 4]

export interface State {
  q: string
  format: Format | ''
  category: string
  exporter: string
  /** Bytes, from and up to. */
  from: number
  to: number
  has: string[]
  mark: Verdict | 'any' | 'none' | 'note' | ''
  sort: Sort
  seed: number
  player: PlayerName
  cell: keyof typeof CELLS
  bg: keyof typeof BACKGROUNDS
  still: boolean
  /** Place of the first file on the screen. */
  at: number
  /** The file that is open, and the players next to each other. */
  file: string
  players: PlayerName[]
  frame: number | undefined
  /** The state machine that plays it, `off` for none, or what the file says. */
  machine: string
  /** Where that is, if not where it starts. */
  state: string
  /** Its inputs that are not as the file has them, `name:value,…`. */
  inputs: string
  speed: number
  size: keyof typeof SIZES
}

const one = <T extends string>(given: string | null, all: object | readonly string[], usual: T): T =>
  (given && (Array.isArray(all) ? all.includes(given) : Object.hasOwn(all, given)) ? given : usual) as T
const number = (given: string | null, usual: number) => (given && Number.isFinite(+given) ? +given : usual)
const list = (given: string | null) => given?.split(',').filter(Boolean) ?? []

export function read(search = location.search): State {
  const it = new URLSearchParams(search)
  const wanted = one<PlayerName>(it.get('player'), PLAYERS, 'engine')
  const format = one<Format | ''>(it.get('format'), FORMATS, formatFor(wanted) ?? '')
  const player = (formatFor(wanted) ?? format) === format ? wanted : 'engine'
  const players = list(it.get('players')).filter((name): name is PlayerName => Object.hasOwn(PLAYERS, name)).slice(0, 4)
  return {
    q: it.get('q') ?? '', format, category: it.get('category') ?? '', exporter: it.get('exporter') ?? '', from: number(it.get('from'), 0), to: number(it.get('to'), 0), has: list(it.get('has')),
    mark: one(it.get('mark'), [...VERDICTS, 'any', 'none', 'note'], ''), sort: one(it.get('sort'), SORTS, 'name'), seed: number(it.get('seed'), 1), player, cell: one(it.get('cell'), CELLS, 'm'),
    bg: one(it.get('bg'), BACKGROUNDS, 'page'), still: it.has('still'), at: number(it.get('at'), 0), file: it.get('file') ?? '', players: players.length ? players : [player],
    machine: it.get('machine') ?? '', state: it.get('state') ?? '', inputs: it.get('inputs') ?? '',
    frame: it.has('frame') ? number(it.get('frame'), 0) : undefined, speed: number(it.get('speed'), 1) || 1, size: one(it.get('size'), SIZES, 'fit'),
  }
}

/** What another file has no use for. */
export const FRESH = { frame: undefined, machine: '', state: '', inputs: '' } satisfies Partial<State>

const packed = (it: string) => encodeURIComponent(it)
export const packInputs = (values: Iterable<[string, unknown]>) => [...values].map(([name, value]) => `${packed(name)}:${packed(`${value}`)}`).join()
export function unpackInputs(text: string): [name: string, value: string][] {
  try {
    return list(text).map((it) => it.split(':').map(decodeURIComponent) as [string, string])
  } catch {
    // Somebody has cut the link.
    return []
  }
}

export function write(it: State): string {
  const all: Record<string, string | number | false | undefined> = {
    file: it.file, players: it.file && it.players.join() !== it.player && it.players.join(), frame: it.file ? it.frame : undefined,
    machine: it.file && it.machine, state: it.file && it.state, inputs: it.file && it.inputs, speed: it.speed !== 1 && it.speed, size: it.size !== 'fit' && it.size,
    q: it.q, format: it.format, category: it.category, exporter: it.exporter, from: it.from, to: it.to, has: it.has.join(), mark: it.mark, sort: it.sort !== 'name' && it.sort, seed: it.sort === 'shuffle' && it.seed,
    player: it.player !== 'engine' && it.player, cell: it.cell !== 'm' && it.cell, bg: it.bg !== 'page' && it.bg, still: it.still && 1, at: it.at,
  }
  const text = Object.entries(all).filter(([name, value]) => value || (name === 'frame' && value === 0)).map(([name, value]) => `${name}=${encodeURIComponent(String(value)).replace(/%2F/g, '/').replace(/%2C/g, ',').replace(/%3A/g, ':')}`).join('&')
  return text ? `?${text}` : '/'
}
