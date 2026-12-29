/**
 * Puts the files next to a JSON into it, for the engine. A build gives the JSON another name and place, and only the
 * browser would know where that is, so nothing could tell it where they are.
 */
import type { loader } from './disk.ts'

type Kind = 'image' | 'sound' | 'font'

/** What the player takes of one sound. */
const MOST = 16e6

/** How files start. Nothing else goes into a page: a JSON from elsewhere could refer to any file of this machine. */
const starts: Record<Kind, [type: string, start: RegExp][]> = {
  image: [
    ['image/png', /^\x89PNG/], ['image/jpeg', /^\xff\xd8\xff/], ['image/gif', /^GIF8/], ['image/webp', /^RIFF[^]{4}WEBP/], ['image/avif', /^[^]{4}ftypavi[fs]/],
    ['image/svg+xml', /^(\xef\xbb\xbf)?\s*(<(\?xml|!--|!doctype svg)[^]*)?<svg[\s>]/i],
  ],
  sound: [
    ['audio/wav', /^RIFF[^]{4}WAVE/], ['audio/ogg', /^OggS/], ['audio/flac', /^fLaC/], ['audio/mp4', /^[^]{4}ftyp/], ['audio/webm', /^\x1a\x45\xdf\xa3/], ['audio/aiff', /^FORM[^]{4}AIF/],
    ['audio/aac', /^\xff[\xf0\xf1\xf8\xf9]/], ['audio/mpeg', /^(ID3|\xff[\xe0-\xff])/],
  ],
  font: [['font/woff2', /^wOF2/], ['font/woff', /^wOFF/], ['font/otf', /^OTTO/], ['font/ttf', /^(\0\x01\0\0|true)/]],
}

export interface Whole {
  data: Buffer
  /** For the report. */
  note: string
  /** Whether sounds were left where they are. */
  silent: boolean
  /** What is wrong with those that are not in it, and are missing now. */
  problems: string[]
}

const objects = (all: unknown): any[] => (Array.isArray(all) ? all.filter((it) => it && typeof it === 'object') : [])
/** Whether a path is one from the JSON, rather than from the root of a site or another one. */
export const isBeside = (path: unknown): path is string => typeof path === 'string' && !!path && !/^(\/|\w[\w+.-]*:)/.test(path)

export const audio = (data: Uint8Array) => starts.sound.some(([, start]) => start.test(String.fromCharCode(...data.subarray(0, 16))))

/** `sounds`: whether anybody wants to hear them. */
export async function whole(source: Buffer, load: ReturnType<typeof loader>, sounds: boolean): Promise<Whole> {
  const made: Whole = { data: source, note: '', silent: false, problems: [] }
  let it: any
  try {
    it = JSON.parse(source.toString())
  } catch {
    // The player says more about it.
    return made
  }
  const assets = objects(it?.assets)
  const used = new Map(objects([it, ...assets]).flatMap(({ layers }) => objects(layers)).map(({ ty, refId }) => [`${refId}`, ty]))
  const found: { kind: Kind; path: unknown; put(uri: string): void }[] = [
    ...assets.filter(({ id }) => [2, 6].includes(used.get(`${id}`))).map((asset) => ({ asset, kind: used.get(`${asset.id}`) === 6 ? ('sound' as const) : ('image' as const) })),
    ...objects(Object.values(it?.slots ?? {})).flatMap(({ p }) => objects([p])).map((asset) => ({ asset, kind: 'image' as const })),
  ].filter(({ asset: { p } }) => typeof p === 'string' && !p.startsWith('data:')).map(({ asset, kind }) => ({ kind, path: `${asset.u ?? ''}${asset.p}`, put: (p) => Object.assign(asset, { u: '', p, e: 1 }) }))
  found.push(...objects(it?.fonts?.list).map((font) => ({ kind: 'font' as const, path: font.fPath, put: (uri: string) => void (font.fPath = uri) })))

  let bytes = 0
  await Promise.all(found.map(async ({ kind, path, put }) => {
    if (!isBeside(path)) return
    if (kind === 'sound' && !sounds) return void (made.silent = true)
    const data = await load(path)
    if (!data) return void made.problems.push(`uses ${path}, but there is no such file`)
    const head = data.toString('latin1', 0, 4096)
    const [type] = starts[kind].find(([, start]) => start.test(head)) ?? []
    // A font can also be a stylesheet.
    if (!type) return void made.problems.push(`uses ${path}, but the build can't read it as ${kind === 'image' ? 'an' : 'a'} ${kind}`)
    if (kind === 'sound' && data.length > MOST) return void made.problems.push(`uses ${path}, but a sound can only have 16 MB`)
    put(`data:${type};base64,${data.toString('base64')}`)
    bytes += data.length
  }))
  if (bytes) Object.assign(made, { data: Buffer.from(JSON.stringify(it)), note: `, files next to it ${(bytes / 1024).toFixed(1)} KB` })
  return made
}
