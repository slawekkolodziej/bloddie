/** The list of files, and what the server says about them. */
import { nameOf, type FileInfo, type Listing, type Made, type Mark, type Setup, type Way } from '../server/files.ts'
import type { Layers } from './riv.ts'

export type { FileInfo, Made, Mark, Setup, Verdict, Way } from '../server/files.ts'
export { VERDICTS } from '../server/files.ts'

export interface Entry {
  path: string
  name: string
  site: string
  category: string
  exporter: string
  bytes: number
  gzip: number
  width: number
  height: number
  rate: number
  first: number
  last: number
  layers: number
  tags: string[]
  /** A state machine plays it from the start, so it has no frames to go through. */
  free: boolean
  /** A hold-out file, which is only here while the switch is on. */
  exam: boolean
  /** In lower case: what the search looks at, and the name to sort by. */
  text: string
  key: string
}

export async function get<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options)
  const it = await response.json().catch(() => ({ error: `The server says ${response.status}` }))
  if (!response.ok) throw new Error(it.error)
  return it
}

export const FORMATS = { lottie: 'Lottie', rive: 'Rive' } as const
export type Format = keyof typeof FORMATS
export const formatOf = ({ path }: Pick<Entry, 'path'>): Format => (path.endsWith('.riv') ? 'rive' : 'lottie')

const escaped = (path: string) => path.split('/').map(encodeURIComponent).join('/')
const at = (what: string, { path, exam }: Pick<Entry, 'path' | 'exam'>) => `${exam ? '/exam' : ''}/${what}/${escaped(path)}`

export const urlOf = (entry: Entry) => at('files', entry)
export const flatOf = (entry: Entry, signal: AbortSignal) => fetch(at('flat', entry), { signal }).then(async (response) => (response.ok ? response.text() : Promise.reject(new Error((await response.json()).error))))
export const detailsOf = (entry: Entry) => get<FileInfo>(at('api/file', entry))
/** The state machine of a .riv file. */
export const layersOf = (entry: Entry) => get<Layers | null>(at('api/layers', entry))
export const builtOf = (entry: Entry, way: Way, signal: AbortSignal) => get<Made>(at(`build/${way}`, entry), { signal })
export const setupOf = () => get<Setup>('/api/setup')
export const marksOf = (exam: boolean) => get<Record<string, Mark>>(`${exam ? '/exam' : ''}/api/marks`)
export const saveMark = ({ path, exam }: Entry, mark: Partial<Mark>) => get<Mark | null>('/api/marks', { method: 'PUT', body: JSON.stringify({ ...mark, path, exam }) })

export async function listOf(exam: boolean): Promise<Entry[]> {
  const { sites, categories, exporters, tags, rows } = await get<Listing>(`${exam ? '/exam' : ''}/api/list`)
  return rows.map(([path, site, category, exporter, bytes, gzip, width, height, rate, first, last, layers, has]) => ({
    path, name: nameOf(path), site: sites[site]!, category: categories[category]!, exporter: exporters[exporter]!, bytes, gzip, width, height, layers,
    // What has no length is a still, and clocks have to divide by it.
    rate: rate || 30, first, last: last > first ? last : first + 1,
    tags: has.map((tag) => tags[tag]!), free: path.endsWith('.riv') && has.some((tag) => tags[tag] === 'state-machine'), exam, text: `${path} ${sites[site]}`.toLowerCase(), key: nameOf(path).toLowerCase(),
  }))
}

export const kb = (bytes: number) => (bytes < 1e6 ? `${(bytes / 1024).toFixed(bytes < 10_240 ? 1 : 0)} KB` : `${(bytes / 1048576).toFixed(1)} MB`)
