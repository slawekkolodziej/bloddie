import { formatOf, type Entry, type Mark } from './data.ts'
import type { State } from './state.ts'

/** Whether a file has a tag, or one of its kind: `effects` is any of them. */
type Test = (it: Entry) => boolean

function tests(state: State, marks: Record<string, Mark>): Record<string, Test> {
  const words = state.q.toLowerCase().split(/\s+/).filter(Boolean)
  const all: Record<string, Test> = {}
  if (words.length) all.q = ({ text }) => words.every((word) => text.includes(word))
  if (state.format) all.format = (it) => formatOf(it) === state.format
  if (state.category) all.category = ({ category }) => category === state.category
  if (state.exporter) all.exporter = ({ exporter }) => exporter === state.exporter
  if (state.from) all.from = ({ bytes }) => bytes >= state.from
  if (state.to) all.to = ({ bytes }) => bytes < state.to
  if (state.has.length) all.has = ({ tags }) => state.has.every((tag) => tags.includes(tag))
  if (state.mark) all.mark = ({ path }) => {
    const it = marks[path]
    return state.mark === 'none' ? !it : state.mark === 'any' ? !!it : state.mark === 'note' ? !!it?.note : it?.verdict === state.mark
  }
  return all
}

/** FNV-1a: the same order for everybody who has the same seed. */
function hash(text: string, seed: number): number {
  let h = 2166136261 ^ seed
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  h ^= h >>> 15
  return Math.imul(h, 2246822519) >>> 0
}

function order({ sort, seed }: State): (it: Entry) => number {
  switch (sort) {
    case 'large': return (it) => -it.bytes
    case 'small': return (it) => it.bytes
    case 'layers': return (it) => -it.layers
    case 'simple': return (it) => it.layers
    case 'long': return (it) => -(it.last - it.first) / (it.rate || 1)
    case 'shuffle': return ({ path }) => hash(path, seed)
    default: return () => 0
  }
}

export interface Found {
  files: Entry[]
  /** How many there would be with each choice, and all else as it is. */
  categories: Map<string, number>
  exporters: Map<string, number>
  tags: Map<string, number>
}

export function find(all: Entry[], state: State, marks: Record<string, Mark>): Found {
  const checks = Object.entries(tests(state, marks))
  const found: Found = { files: [], categories: new Map(), exporters: new Map(), tags: new Map() }
  const count = (map: Map<string, number>, name: string) => map.set(name, (map.get(name) ?? 0) + 1)
  for (const it of all) {
    // Only what fails nothing, or nothing but the menu itself, counts for that menu.
    let failed: string | undefined
    let many = false
    for (const [name, test] of checks) {
      if (test(it)) continue
      many = !!failed
      failed = name
      if (many) break
    }
    if (many) continue
    if (!failed || failed === 'category') count(found.categories, it.category)
    if (!failed || failed === 'exporter') count(found.exporters, it.exporter)
    if (failed) continue
    found.files.push(it)
    for (const tag of it.tags) count(found.tags, tag)
  }
  const by = order(state)
  const keys = new Map(found.files.map((it) => [it, by(it)]))
  // They come sorted by path. Not with a collator, since each browser has another one, and links say where on the page one was.
  found.files.sort((a, b) => keys.get(a)! - keys.get(b)! || (state.sort === 'name' ? (a.key < b.key ? -1 : a.key > b.key ? 1 : 0) : 0))
  return found
}
