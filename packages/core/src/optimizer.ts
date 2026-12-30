/**
 * Everything that a page needs for one animation, and less of it: `optimize()`. It knows no files and no platform. What those have to bring is in `Host`:
 * node.ts has threads, and isolate.ts is for where there is only one.
 */
import { createHash } from 'node:crypto'
import { deflateRawSync } from 'node:zlib'
import { FORMAT } from '../../tiny/format.ts'
import { actsOf, isRiv, machineOf, momentOf } from './attributes.ts'
import { rivPlayer } from './program.ts'
import { buildFor } from '../../tiny/parts.ts'
import { whole } from './beside.ts'
import type { Job } from './codecs.ts'
import type { Converted, ConvertOptions } from './convert.ts'
import { refusal, tooMuch } from './css.ts'
import { isActed, segmentOf, wantsSound, type Attributes } from './elements.ts'
import { shrinker } from './images.ts'
import { written, type BuiltAnimation, type Given } from './markup.ts'
import { dataUri, kb, prepare, type Limits } from './prepare.ts'
import { allowing, Budget, reach, type Fetch } from './reach.ts'
import { base, css } from './styles.ts'

type Bytes = Uint8Array | ArrayBuffer

export interface OptimizeOptions {
  /** Estimated share of the work, from 0 to 1. */
  progress?: (share: number) => void
  /** The hosts that files may come from: `example.com`, or `*.example.com` for all its subdomains. Needed for a URL. */
  allow?: string[]
  /** How the page plays it, as for `markup()`. Choose `state-machine` for .lottie or .riv and `artboard` for .riv. */
  attributes?: Given
  /** Keeps a file and gives its URL. The name changes with the content, so browsers can keep it for ever. Without it all goes into the page. */
  put?: (name: string, data: Uint8Array, type: string) => Promise<string> | string
  /** Finds the images and fonts next to a JSON, by what it calls them. With a URL they come from there. */
  load?: (path: string) => Promise<Bytes | null | undefined> | Bytes | null | undefined
  /** After so long the page gets the original Lottie file or an error for .riv. On Workers the platform sets the limit. Default 30. */
  seconds?: number
}

/** For `src` of a component, or for `markup()`. It is plain JSON. */
export interface Optimized extends BuiltAnimation {
  /** What plays it: `css` is nothing at all. The others are in `bloddie/optimized`, which only downloads what a page needs. */
  player: 'css' | 'compiled' | 'program' | 'engine'
  /** Why it takes the engine, or what is missing. */
  problem?: string
  /** Another time that may be different, as there was too little time. Do not keep it for long. */
  temporary?: true
}

export type Optimize = (source: string | URL | Bytes, options?: OptimizeOptions) => Promise<Optimized>

/** What is not the same everywhere. */
export interface Host {
  compiler(): WebAssembly.Module | Promise<WebAssembly.Module>
  /** The browser can explain the choice without changing the saved animation. */
  explain?(before: number, reason: string | undefined, modules: number, sounds: boolean): void
  film?(facts: NonNullable<Converted['film']>['facts']): void
  /** Fails after `most` milliseconds, if it can. */
  convert(source: Uint8Array, options: ConvertOptions, most: number): Promise<Converted>
  encode(job: Job, millions: number): Promise<Uint8Array>
  fetch: Fetch
}

/** Bytes of a file, and of those next to it, together. The largest of 4,247 animations from websites has 15 million. */
const MOST = 16 << 20
/** Of WebP. Not every player of Lottie files knows AVIF. */
const QUALITY = 90
/** Up to so many bytes go into the page, where they could be files, and where they could not. */
const INLINE = 4096
const MOST_INLINE = 40_000
/** A first picture that is larger than this when packed is not worth it. */
const STILL = 40_000

/** What says that it was too much for this machine, rather than wrong: threads pass on words alone. */
const LIMITS = /memory|thread/
const SLOW = 'it took too long'

const messageOf = (error: unknown) => (error instanceof Error ? error.message : `${error}`)
const bufferOf = (data: Bytes) => (ArrayBuffer.isView(data) ? Buffer.from(data.buffer, data.byteOffset, data.byteLength) : Buffer.from(data))

/** A file, and what can be made of it until `end`. Fails if it is no animation. */
export async function open({ convert: run, encode, compiler, film: describe }: Host, source: Buffer, end: number, load: OptimizeOptions['load'], attributes: Attributes = {}) {
  const riv = isRiv(source)
  if (riv) new Budget(MOST).take(source.length)
  const selection = riv ? { ...machineOf(attributes), artboard: attributes.artboard } : {}
  const convert = (data: Uint8Array, options: ConvertOptions = {}) => run(data, { ...options, ...selection }, Math.max(1, end - Date.now()))
  const late = () => Date.now() > end - 100
  const why = (error: unknown) => (late() ? SLOW : messageOf(error))
  /** Codecs have no end of their own. What is still running then only costs time. */
  const inTime = async <T>(work: Promise<T>) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const over = new Promise<never>((_, fail) => (timer = setTimeout(() => fail(new Error(SLOW)), Math.max(1, end - Date.now()))))
    return Promise.race([work, over]).finally(() => clearTimeout(timer))
  }
  // Nothing of what is not an animation gets into a page, whatever fails after that.
  const about = await convert(source).catch((error) => {
    if (riv) throw new Error(`Cannot play this .riv file: ${why(error)}`)
    // Node gives its own errors a code, such as for a file of ours that is not there.
    throw new Error(late() || (error as { code?: string }).code || LIMITS.test(messageOf(error)) ? why(error) : `This is not a Lottie animation: ${messageOf(error)}`)
  })

  const problems: string[] = []
  const { slim, shrink, paint } = shrinker(QUALITY, { encode, lossy: 'lossy-webp', kept: (_, make) => make() })
  // Only build plugins ship the AVIF encoder for rough pictures.
  const rough = async (svg: string) => svg
  const near = new Map<string, Promise<Buffer | undefined>>()
  const find = (path: string) => {
    if (!near.has(path)) near.set(path, (async () => load!(path))().then((data) => (data ? shrink(bufferOf(data)) : undefined), () => undefined))
    return near.get(path)!
  }
  const { source: small, sizes } = await inTime(slim(source)).catch((error) => (problems.push(`images not changed: ${why(error)}`), { source, sizes: { before: 0, after: 0 } }))
  const archive = source[0] === 0x50 && source[1] === 0x4b
  const extension = riv ? '.riv' : archive ? '.lottie' : '.json'

  return {
    about, problems, late, extension,
    type: archive ? 'application/zip' : 'application/json',
    /** The first picture, and with a `segment` the elements for CSS. */
    prepare: (name: string, attributes: Attributes, limits: Limits, segment?: readonly number[]) =>
      prepare(name + extension, small, momentOf(attributes), { convert, limits, segment, original: source, sizes, rough, ...(load && { load: find }), ...(attributes.theme && { theme: attributes.theme }) }),
    /** For our own player. */
    async compiled(theme?: string): Promise<{ data: Buffer; extension: string; program?: true; score?: Uint8Array } | { data?: undefined; problem: string }> {
      try {
        const { film, filmProblem, riv } = await convert(small, { film: true, slots: true, sound: wantsSound(attributes), ...(!about.riv && actsOf(attributes)), format: FORMAT, paint, ...(theme && { theme }), ...(load && { load: find }) })
        if (riv && !film) {
          if (!riv.program) return { problem: riv.problem ?? filmProblem! }
          const { build, notes } = rivPlayer([riv], [attributes.render])
          if (notes[0]) problems.push(notes[0])
          return { data: deflateRawSync(riv.program.data, { level: 9 }), extension: `.${build}.bin`, program: true, ...(riv.program.score && { score: riv.program.score }) }
        }
        if (film?.unacted) return { problem: film.unacted }
        if (film) describe?.(film.facts)
        // The name of the smallest build that plays it: `bloddie/optimized` loads no more than that.
        return film ? { data: deflateRawSync(film.data, { level: 9 }), extension: `.${buildFor(film.facts)}.bin`, ...(film.score && { score: film.score }) } : { problem: filmProblem! }
      } catch (error) {
        return { problem: why(error) }
      }
    },
    /** For every player, with the files next to it. */
    async lottie(sounds: boolean): Promise<Buffer> {
      if (!sounds && (archive || !load)) return small
      const it = await inTime(whole(small, load ? find : undefined, sounds, sounds ? await compiler() : undefined)).catch((error) => (problems.push(`files next to it not included: ${why(error)}`), { data: small, problems: [] }))
      problems.push(...it.problems.map((problem) => `it ${problem}`))
      return it.data
    },
  }
}

/** What a file is called. The same content has the same name, whoever has put it there. */
const nameOf = (name: string, extension: string, data: Uint8Array) => `${name}-${createHash('sha256').update(data).digest('hex').slice(0, 16)}${extension}`
/** By that the player knows which they are, also from who gives his files names of his own. */
const marked = (url: string, extension: string) => (url.endsWith(extension) ? url : `${url}#${extension}`)

export const optimizer = (host: Host): Optimize => async (from, { allow, attributes: given = {}, put, load, seconds = 30, progress } = {}) => {
  const end = Date.now() + seconds * 1000
  let source: Buffer
  let url: URL | undefined
  if (typeof from === 'string' || from instanceof URL) {
    if (!allow) throw new Error('bloddie: optimize() needs "allow" for a URL: a list of the hosts that files may come from, such as { allow: ["cms.example.com"] }')
    const way = { allowed: allowing(allow), fetch: host.fetch }
    const [budget, signal] = [new Budget(MOST), AbortSignal.timeout(seconds * 1000)]
    source = bufferOf(await reach(`${from}`, way, budget, signal))
    url = new URL(from)
    load ??= (path) => reach(new URL(path, url).href, way, budget, signal)
  } else source = bufferOf(from)

  const attributes = written(given)
  let last = 0
  progress?.(0)
  const report = (share: number) => {
    if (share > last) progress?.(last = share)
  }
  const watching: Host = progress ? { ...host, convert: (data, options, most) => host.convert(data, { ...options, progress: report }, most) } : host
  const file = await open(watching, source, end, load, given['state-machine'] === false ? { ...attributes, 'state-machine': 'false' } : attributes)
  const { about, problems } = file
  // The compiler has already selected the machine. Lottie checks this attribute at playback.
  if (about.riv?.warning) problems.push(about.riv.warning)
  if (about.riv) delete attributes['state-machine']
  const name = url?.pathname.split('/').at(-1)!.replace(/\.\w+$/, '').replace(/[^\w-]+/g, '-').slice(0, 40) || 'animation'
  const inline = put ? INLINE : MOST_INLINE
  const upload = async (data: Uint8Array, extension: string, type: string) => {
    const at = await put!(nameOf(name, extension, data), data, type)
    if (typeof at !== 'string') throw new Error('bloddie: "put" has to return the URL of the file')
    return at
  }

  const segment = refusal(attributes) ? undefined : segmentOf(attributes)
  const it = await file.prepare(name, attributes, { inline, most: STILL }, segment)
  const { still, elements } = it
  const size = { width: it.width || about.width!, height: it.height || about.height! }
  const finish = (made: Pick<Optimized, 'src' | 'player'> & Partial<Optimized>): Optimized => {
    report(1)
    return { ...size, ...made, ...(problems.length && { problem: problems.join('; ') }), ...(problems.length && file.late() && { temporary: true }) }
  }

  const reason = refusal(attributes) ?? tooMuch(attributes, it) ?? (!put && elements && elements.images.reduce((sum, { data }) => sum + data.length, 0) > inline ? 'the images are too large to put in the page' : undefined)
  host.explain?.(it.before, reason, it.modules, it.sounds)
  if (elements && !reason) {
    const { html, css, images, size: _, count: __, area: ___, ...rest } = elements
    const urls = await Promise.all(images.map(({ type, data }) => (put ? upload(data, `.${type}`, `image/${type}`) : `data:image/${type};base64,${data.toString('base64')}`)))
    return finish({ src: '', player: 'css', elements: { ...rest, html: html.replace(/bloddie:(\d+)/g, (_, i) => urls[i]!), css: base + css } })
  }

  const picture = still && { css, stillFrame: still.frame, still: put && still.size > inline ? await upload(Buffer.from(still.svg), '.svg', 'image/svg+xml') : dataUri(still.svg) }
  const loud = !!about.sounds && wantsSound(attributes)
  const no = !about.riv && attributes.render === 'engine' ? 'you asked for engine' : file.extension === '.json' && isActed(attributes) ? 'a state machine plays it' : undefined
  const film = no === undefined ? await file.compiled(attributes.theme) : { problem: no }
  if (film.data) {
    const { data, extension, score } = film
    const type = 'application/octet-stream'
    if (data.length + (score?.length ?? 0) <= inline || put) {
      const url = data.length <= inline ? `data:${type};base64,${data.toString('base64')}` : await upload(data, extension, type)
      const extra = score && (put ? await upload(score, '.score', type) : `data:${type};base64,${Buffer.from(score).toString('base64')}`)
      return finish({ ...picture, src: marked(url, extension) + (extra ? `#sound=${extra}` : ''), ...(extra && { sound: true }), player: film.program ? 'program' : 'compiled' })
    }
    problems.push(`not compiled: with ${kb(data.length + (score?.length ?? 0))} it is too large for the page, and there is no "put" to keep it elsewhere`)
  } else problems.push(`not compiled: ${film.problem}`)

  if (about.riv) throw new Error(`bloddie: ${problems.join('; ')}`)
  const data = await file.lottie(loud)
  const engine = (src: string) => finish({ ...picture, src, player: 'engine', ...(loud && { sound: true }) })
  // As text it compresses better than with base64.
  const text = file.extension === '.json' ? `data:${file.type},${encodeURIComponent(data.toString())}` : `data:${file.type};base64,${data.toString('base64')}`
  if (text.length <= inline * 4 / 3) return engine(text)
  if (put) return engine(await upload(data, file.extension, file.type))
  if (!url) throw new Error(`bloddie: The animation has ${kb(data.length)}, which is too much to put into the page. Give optimize() a "put" that keeps files${film.data ? '' : `. It is ${problems.at(-1)}`}`)
  problems.push(`the page loads ${url.href}, so ${url.host} has to allow that with the CORS header "Access-Control-Allow-Origin"`)
  return engine(url.href)
}
