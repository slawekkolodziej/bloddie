/**
 * Makes an animation smaller: bytes in, bytes out. It knows no network, no files and no platform. What those have to bring is in `Host`: optimize.ts has
 * threads, and isolate.ts is for where there is only one.
 */
import { deflateRawSync } from 'node:zlib'
import { FORMAT } from '../../tiny/parts.ts'
import { whole } from './beside.ts'
import type { Job } from './codecs.ts'
import type { Converted, ConvertOptions } from './convert.ts'
import { ACTS } from './elements.ts'
import { shrinker } from './images.ts'

/**
 * `lottie` is what came in, JSON or an archive, with smaller images: every player takes it. `compiled` is for the players of Bloddie, and is a
 * `lottie` if it cannot be. `svg` is a picture of the first frame.
 */
export type Format = 'lottie' | 'compiled' | 'svg'
export const FORMATS: readonly Format[] = ['lottie', 'compiled', 'svg']

export interface OptimizeOptions {
  /** Default `lottie`. */
  format?: Format
  /** Finds the images, fonts and sounds that a JSON only refers to, by what it calls them. Without it they stay where they are. */
  load?: (path: string) => Promise<Uint8Array | null | undefined> | Uint8Array | null | undefined
  /** After so long the answer is the original. Where there are no threads nothing can stop what has begun, so there it is the platform that has to. Default 60. */
  seconds?: number
}

export interface Optimized {
  data: Uint8Array
  /** For `Content-Type`. */
  type: string
  /** For a name, with the dot. */
  extension: string
  format: Format
  /** Why it is not what was asked for, or not all of it. */
  problem?: string
  /** Another time that may be different: there was too little time. */
  temporary?: true
}

/** What is not the same everywhere. */
export interface Host {
  /** Fails after `most` milliseconds, if it can. */
  convert(source: Uint8Array, options: ConvertOptions, most: number): Promise<Converted>
  encode(job: Job, millions: number): Promise<Uint8Array>
}

/** What says that it was too much for this machine, rather than wrong: threads pass on words alone. */
const LIMITS = /memory|thread/

/** That these bytes are no animation. All other problems are ours. */
export class NotAnimation extends Error {}

/** Of WebP. */
const QUALITY = 90

const isArchive = (data: Uint8Array) => data[0] === 0x50 && data[1] === 0x4b
const messageOf = (error: unknown) => (error instanceof Error ? error.message : `${error}`)

export type Optimize = (source: Uint8Array | ArrayBuffer, options?: OptimizeOptions) => Promise<Optimized>

/** Fails with `NotAnimation` for all that is none, and for an `svg` that cannot be. */
export const optimizer = (host: Host): Optimize => async (bytes, { format = 'lottie', load, seconds = 60 } = {}) => {
  const source = ArrayBuffer.isView(bytes) ? Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength) : Buffer.from(bytes)
  const end = Date.now() + seconds * 1000
  const convert = (data: Uint8Array, options: ConvertOptions = {}) => host.convert(data, options, Math.max(1, end - Date.now()))
  const archive = isArchive(source)
  const asIs = (data: Uint8Array): Optimized => ({ data, format: 'lottie', ...(archive ? { type: 'application/zip', extension: '.lottie' } : { type: 'application/json', extension: '.json' }) })

  // Nothing of what is not an animation gets out, whatever fails after that.
  const late = () => Date.now() > end - 100
  await convert(source).catch((error) => Promise.reject(late() || LIMITS.test(messageOf(error)) ? error : new NotAnimation(messageOf(error))))
  const problems: string[] = []
  const failed = (what: string, error: unknown) => void problems.push(`${what}: ${late() ? 'it took too long' : messageOf(error)}`)

  const { slim, shrink, paint } = shrinker(QUALITY, { encode: host.encode, lossy: 'lossy-webp', kept: (_, make) => make() })
  const near = new Map<string, Promise<Buffer | undefined>>()
  const find = (path: string) => {
    if (!near.has(path)) near.set(path, (async () => load!(path))().then((data) => (data ? shrink(Buffer.from(data)) : undefined), () => undefined))
    return near.get(path)!
  }
  /** Codecs have no end of their own. What is still running then only costs time. */
  const inTime = async <T>(work: Promise<T>) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const over = new Promise<never>((_, fail) => (timer = setTimeout(() => fail(new Error('it took too long')), end - Date.now())))
    return Promise.race([work, over]).finally(() => clearTimeout(timer))
  }
  const small = await inTime(slim(source)).then((it) => it.source, (error) => (failed('images not changed', error), source))
  const finish = (made: Optimized): Optimized => ({ ...made, ...(problems.length && { problem: problems.join('; ') }), ...(problems.length && late() && { temporary: true }) })

  if (format === 'svg') {
    const { still, stillProblem } = await convert(small, { still: { frame: 'first', loop: true }, ...(load && { load: find }) })
    if (!still?.svg) throw new Error(stillProblem ?? 'the first frame is empty')
    return finish({ data: Buffer.from(still.svg), type: 'image/svg+xml', extension: '.svg', format })
  }
  if (format === 'compiled') {
    try {
      const { film, filmProblem } = await convert(small, { film: true, slots: true, format: FORMAT, paint, ...(load && { load: find }) })
      const problem = film?.facts.acts ? ACTS : filmProblem
      if (!problem) return finish({ data: deflateRawSync(film!.data, { level: 9 }), type: 'application/octet-stream', extension: '.bin', format })
      problems.push(`not compiled: ${problem}`)
    } catch (error) {
      failed('not compiled', error)
    }
  }
  if (archive || !load) return finish(asIs(small))
  const { data, problems: missing } = await inTime(whole(small, find, true)).catch((error) => (failed('files next to it not included', error), { data: small, problems: [] }))
  problems.push(...missing.map((problem) => `it ${problem}`))
  return finish(asIs(data))
}
