/** The answers to `?file=…`, for everything that has `Request` and `Response`. */
import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import { FORMAT } from '../../tiny/parts.ts'
import { FORMATS, NotAnimation, type Format, type Optimize, type Optimized } from './optimizer.ts'
import { allowing, Budget, reach, Refusal, type Fetch } from './reach.ts'

export interface Store {
  get(key: string): Promise<Uint8Array | ArrayBuffer | null | undefined> | Uint8Array | ArrayBuffer | null | undefined
  put(key: string, value: Uint8Array): unknown
}

interface Common {
  /** Keeps results, for platforms without a cache in front, or with one for each of many places. */
  store?: Store
  /** After so many the answer is the original. It has to be less than what the platform allows. Default 25. */
  seconds?: number
}

/** Where files come from: one of both, as there is no default that would be safe. */
export type OptimizerOptions = Common &
  (
    | {
        /** `file` is a URL on one of these hosts, such as `example.com`, or `*.example.com` for all that end with that. */
        allow: string[]
        load?: undefined
      }
    | {
        /** `file` is whatever this understands, such as a key in a bucket. Answers are kept by caches for everybody: files that only some may see are not for this. */
        load: (file: string, request: Request) => Promise<Uint8Array | ArrayBuffer | null | undefined> | Uint8Array | ArrayBuffer | null | undefined
        allow?: undefined
      }
  )

export interface Platform {
  optimize: Optimize
  fetch: Fetch
  /** Whether a request may wait for what another one has begun. */
  shares: boolean
}

/** Changes with everything that decides what comes out. The build of the package fills it in. */
declare const BLODDIE_VERSION: string
const VERSION = typeof BLODDIE_VERSION === 'string' ? BLODDIE_VERSION : 'source'

/** Bytes of a file, and of those next to it, together. The largest of 4,247 animations from websites has 15 million. */
const MOST = 16 << 20

/** A year where the platform keeps it, as that can be emptied, and a day in browsers, as they cannot. */
const LONG = 'public, max-age=86400, s-maxage=31536000'
/** What another time can be different. */
const SHORT = 'public, max-age=60'

const SAFE = {
  'access-control-allow-origin': '*',
  'access-control-expose-headers': 'x-bloddie',
  'x-content-type-options': 'nosniff',
  // For who opens an SVG as a page of its own.
  'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
}

const PARAMETERS = ['file', 'format', 'v']
/** What leads out of a folder, for whoever loads from one. */
const CLIMBS = /(^|[/\\])\.\.([/\\]|$)/
const text = (status: number, message: string, headers = {}) => new Response(`${message}\n`, { status, headers: { ...SAFE, 'content-type': 'text/plain; charset=utf-8', 'cache-control': SHORT, ...headers } })
/** Problems have words of strangers in them. */
const plain = (words: string) => words.replace(/[^ -~]+/g, ' ').slice(0, 300)
const copy = (data: Uint8Array | ArrayBuffer) => (ArrayBuffer.isView(data) ? Buffer.from(data.buffer, data.byteOffset, data.byteLength) : Buffer.from(data))

export function handler(options: OptimizerOptions, { optimize, fetch, shares }: Platform) {
  const { allow, load, store, seconds = 25 } = options ?? {}
  if (!allow === !load) throw new Error(`bloddie: createOptimizer needs ${allow ? 'only one of "allow" and "load"' : '"allow" or "load"'}. Use { allow: ['example.com'] } to load files from that host, or { load: async (file) => bytes } to load them yourself`)
  const allowed = allow && allowing(allow)
  const running = new Map<string, Promise<Optimized>>()

  /** What the page asks for, or what is wrong with that. Others than these are refused, as each would be compiled and kept on its own. */
  function read(url: URL): { file: string; format: Format; v: string | null } {
    const odd = [...url.searchParams.keys()].find((name, i, all) => !PARAMETERS.includes(name) || all.indexOf(name) !== i)
    if (odd !== undefined) throw new Refusal(400, PARAMETERS.includes(odd) ? `The parameter "${odd}" is there twice` : `Unknown parameter "${plain(odd)}"`)
    const [file, format, v] = [url.searchParams.get('file'), (url.searchParams.get('format') ?? 'lottie') as Format, url.searchParams.get('v')]
    if (!file) throw new Refusal(400, 'The "file" parameter is missing')
    if (load && CLIMBS.test(file)) throw new Refusal(400, '"file" must not contain ".."')
    if (!FORMATS.includes(format)) throw new Refusal(400, `"format" must be one of: ${FORMATS.join(', ')}`)
    if ((format === 'compiled') !== (v !== null)) throw new Refusal(400, 'Use "format=compiled" and "v" together. "v" is the format version that your player reads')
    return { file, format, v }
  }

  async function answer(request: Request): Promise<Response> {
    const { file, format, v } = read(new URL(request.url))
    const end = Date.now() + seconds * 1000
    const signal = AbortSignal.timeout(seconds * 1000)
    const budget = new Budget(MOST)
    const inTime = <T>(work: Promise<T>) => Promise.race([work, new Promise<never>((_, fail) => signal.addEventListener('abort', () => fail(new Refusal(504, 'Loading the file took too long')), { once: true }))])
    const open = async (name: string) => {
      if (allowed) return reach(name, { allowed, fetch }, budget, signal)
      const data = await inTime(Promise.resolve(load!(name, request)))
      if (!data) return
      budget.take(data.byteLength)
      return copy(data)
    }
    /** Images and fonts that a JSON refers to: from where it is itself, and nothing above that. */
    const near = async (path: string) => {
      if (allowed) return open(new URL(path, file).href)
      return /^(\/|\w[\w+.-]*:)/.test(path) || CLIMBS.test(path) ? undefined : open(posix.join(posix.dirname(file), path))
    }

    const source = await open(file)
    if (!source?.length) throw new Refusal(404, 'File not found')

    // By what is in the file, so one that changes is another. That is also why a page that asks again for what it has costs no compiling.
    const older = format === 'compiled' && v !== `${FORMAT}`
    const wanted = older ? 'lottie' : format
    const key = createHash('sha256').update(`${VERSION} ${wanted} ${file}\n`).update(source).digest('hex').slice(0, 32)
    const etag = `"${key}"`
    const tags = request.headers.get('if-none-match')?.split(',').map((tag) => tag.trim().replace(/^W\//, ''))
    if (!older && (tags?.includes(etag) || tags?.[0] === '*')) return new Response(null, { status: 304, headers: { ...SAFE, etag, 'cache-control': LONG } })

    const make = async () => {
      // A store that fails only costs time.
      const kept = await (async () => store?.get(key))().catch(() => undefined)
      const known = kept && unwrap(copy(kept))
      if (known) return known
      const made = await optimize(source, { format: wanted, load: near, seconds: Math.max(1, (end - Date.now()) / 1000) })
      if (!made.temporary) await (async () => store?.put(key, wrap(made)))().catch(() => {})
      return made
    }
    let making = running.get(key)
    if (!making) {
      making = make()
      if (shares) {
        running.set(key, making)
        making.finally(() => running.delete(key)).catch(() => {})
      }
    }
    const made = await making.catch((error) => Promise.reject(error instanceof NotAnimation ? new Refusal(415, `This is not a Lottie animation: ${error.message}`) : new Refusal(422, `Could not create ${wanted}: ${error.message}`)))
    const problem = [older && `not compiled: the player reads format version ${plain(v!)}, but this service writes version ${FORMAT}`, made.problem].filter(Boolean).join('; ')
    const lasting = !older && !made.temporary
    return new Response(made.data as Uint8Array<ArrayBuffer>, {
      headers: { ...SAFE, 'content-type': made.type, 'content-length': `${made.data.length}`, 'cache-control': lasting ? LONG : SHORT, 'x-bloddie': plain(`${made.format}${problem && `; ${problem}`}`), ...(lasting && { etag }) },
    })
  }

  return async (request: Request): Promise<Response> => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...SAFE, 'access-control-allow-methods': 'GET, HEAD', 'access-control-allow-headers': '*', 'access-control-max-age': '86400' } })
    if (request.method !== 'GET' && request.method !== 'HEAD') return text(405, 'Only GET and HEAD are supported', { allow: 'GET, HEAD, OPTIONS' })
    const response = await answer(request).catch((error) => {
      if (error instanceof Refusal) return text(error.status, plain(error.message))
      console.error('bloddie:', error)
      return text(500, 'Internal error')
    })
    return request.method === 'HEAD' ? new Response(null, response) : response
  }
}

/** One value for a store: what is known about a result, a new line, and the bytes. */
const wrap = ({ data, ...about }: Optimized) => Buffer.concat([Buffer.from(`${JSON.stringify(about)}\n`), data])
function unwrap(value: Buffer): Optimized | undefined {
  try {
    const at = value.indexOf(10)
    const about = JSON.parse(value.toString('utf8', 0, at))
    return FORMATS.includes(about.format) ? { ...about, data: value.subarray(at + 1) } : undefined
  } catch {}
}
