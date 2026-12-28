/**
 * Images of compiled files, for builds that have any. A file brings them last, in the order in which they are needed, and
 * says from which frame on that is. So playing begins before all are there. Where one is missing when its time comes, time
 * stands still until it is there, as in the engine.
 */
import { Cmd } from '../../player/src/protocol.ts'
import type { Animation } from '../../player/src/worker/animation.ts'
import type { Engine, Film } from './engine.ts'
import { headOf, moreOf } from './head.ts'

/** A state machine can take any path through a program. Only films know the largest image sizes. */
declare const PROGRAMS: boolean

/**
 * So much longer than it has a download is taken to have been going on: the first packets come at once and say nothing of
 * the others. Of 129 files with more than one image, 22 to 26 stop on the way without a rule for when to begin. With
 * this one it was at most 1, and they begin 10 to 20% later, which is still in half the time that all of it takes.
 */
const SETTLE_MS = 100

/** How long the first try to decode an image has until there is another next to it. Each one after it gets twice as long. */
const PATIENCE_MS = 1000

/** The bytes of a stream so far. */
function collect(stream: ReadableStream<Uint8Array>) {
  const from = stream.getReader()
  let all = new Uint8Array(1 << 16)
  const it = {
    /** When it began to come, and how many bytes have. */
    since: 0,
    got: 0,
    heard: () => {},
    stop: () => from.cancel(),
    /** Those from `start` to `end`, or to that of the file, once they are there. */
    async part(start: number, end = Infinity) {
      while (it.got < end) {
        const { value } = await from.read()
        if (!value) break
        it.since ||= performance.now()
        const size = it.got + value.length
        if (size > all.length) {
          const old = all
          all = new Uint8Array(size * 2)
          all.set(old)
        }
        all.set(value, it.got)
        it.got = size
        it.heard()
      }
      return all.slice(start, Math.min(end, it.got))
    },
  }
  return it
}

export interface Streamed extends Film {
  file: ReturnType<typeof collect>
  /** Where in the file the images begin. */
  start: number
  /** Which frame it is at, counted from the first, or nothing if it may be another by now. */
  at: number | undefined
  /** From which frame on it lacks an image, and why that will never come. */
  until: number
  lost?: Error
  /** Time stands still. */
  waits: boolean
  scale?: number
  resize?: () => void
  changed?: boolean
}

/** The last two numbers are the largest drawn sides, in animation units. Older films and programs omit them. */
type Image = [index: number, first: number, size: number, width?: number, height?: number]

function level(width: number, height: number, w: number, h: number, scale: number) {
  // As in engine/album.blood, allow for rounding in the transform.
  const least = Math.max(w / width, h / height) * scale * 0.999
  let n = 0
  if (w && h) while (n < 14 && 0.5 ** (n + 1) >= least) n++
  return n
}

/** Match the engine's four-pixel averages, including the crop at an odd edge. */
async function decode(engine: Images, data: BlobPart, w: number, h: number, scale: () => number | undefined) {
  let bitmap = await createImageBitmap(new Blob([data]))
  const { width, height } = bitmap
  // A small image can arrive before the first size message. Let that message through before choosing a level.
  if (!PROGRAMS && w && h) {
    for (let i = 0; scale() === undefined && i < 200; i++) await new Promise((done) => setTimeout(done, i < 5 ? 0 : 10))
  }
  const n = PROGRAMS ? 0 : level(width, height, w, h, scale() || 0)
  let halves = n
  while (!PROGRAMS && halves-- > 0) {
    const { width, height } = bitmap
    const resizeWidth = width >> 1 || 1
    const resizeHeight = height >> 1 || 1
    const next = await createImageBitmap(bitmap, 0, 0, Math.min(width, resizeWidth * 2), Math.min(height, resizeHeight * 2), { resizeWidth, resizeHeight })
    bitmap.close()
    bitmap = next
  }
  return { pixels: engine.pixels(bitmap), n, width, height }
}

type Images = InstanceType<ReturnType<typeof withImages>>
type Pending = Map<string, ReturnType<typeof decode>>
const decoding = new WeakMap<object, Pending>()

export const withImages = <T extends new (...all: any[]) => Engine<any>>(Base: T) =>
  class extends Base {
    override waits = false

    override load(source: Uint8Array | Response) {
      // Others may want it, too.
      return super.load((source instanceof Response ? source.clone().body : source) as Uint8Array)
    }

    protected override async read(stream: ReadableStream) {
      const file = collect(stream)
      const { streams, words } = headOf(await file.part(0, 44))
      const end = streams[4]!
      /** Of what else there is to know, or nothing if no image comes after that. */
      const length = words[0] && words[10]!
      const start = end + (length || Infinity)
      const more = moreOf(await file.part(end, start))
      return { data: await file.part(0, end), more, file, start, at: 0, until: length ? 0 : Infinity, waits: !!length }
    }

    /** Takes an image. */
    pixels(bitmap: ImageBitmap): ImageBitmap | ImageData { return bitmap }
    put(_film: Streamed, _index: number, _image: ImageBitmap | ImageData) {}

    override view(film: Streamed, w: number, h: number, fit: number, x: number, y: number, unit: number, part = 1) {
      super.view(film, w, h, fit, x, y, unit)
      if (PROGRAMS) return
      const [a, , , d] = this.numbers(4)
      const scale = Math.max(a!, d!) / part
      if (film.scale !== scale) {
        film.scale = scale
        film.resize?.()
      }
    }

    override unload(film: Streamed) {
      film.file.stop()
      super.unload(film)
    }

    override command(film: Streamed, ...rest: [cmd: number, a?: number, b?: number]) {
      if (!PROGRAMS) film.at = undefined
      super.command(film, ...rest)
    }

    override tick(film: Streamed, now: number) {
      if (!PROGRAMS && film.waits) this.command(film, Cmd.Leave)
      const bits = super.tick(film, now)
      if (!PROGRAMS) film.at = this.frame - film.info.firstFrame
      return bits
    }

    /** Whether it is at a frame that lacks an image. */
    lacking(film: Streamed) {
      if (PROGRAMS) return false
      if (film.until < Infinity && film.at === undefined) {
        // This only asks for the frame, since for one that waits no time passes.
        film.waits = true
        this.tick(film, 0)
        const { at } = film
        this.command(film, Cmd.Leave)
        film.at = at
      }
      this.waits = film.waits = film.at! >= film.until
      if (film.waits && film.lost) throw film.lost
      return film.waits
    }

    override render(film: Streamed, ...rest: [fresh: boolean, px: number, size: number]) {
      if (this.lacking(film)) return false
      if (!PROGRAMS && film.changed) {
        rest[0] = true
        film.changed = false
      }
      return super.render(film, ...rest)
    }
  }

/** Gets the images, and answers once the first frame can be drawn. Those after it come while it plays. */
export async function show(animation: Animation, engine: Images, film: Streamed, images: Image[], source: object, alive: () => boolean): Promise<string[]> {
  const { file, info } = film
  let at = film.start
  const all = images.map(([index, first, size, w, h]) => ({ index, first, w, h, start: at, end: (at += size), resize: () => {} }))
  const pending = decoding.get(source) ?? new Map<string, ReturnType<typeof decode>>()
  decoding.set(source, pending)
  // The size can come while the browser is decoding. Start without waiting for it.
  const scale = () => {
    if (PROGRAMS || !alive()) return 0
    if (!film.scale) animation.fit(engine as unknown as Parameters<Animation['fit']>[0])
    return film.scale ?? (animation.options.empty ? 0 : undefined)
  }
  if (!PROGRAMS) film.resize = () => { for (const image of all) image.resize() }
  const missing = new Set(all)
  await new Promise<void>((done, fail) => {
    const look = () => {
      if (!alive()) return done()
      // They come in order, but need not be decoded in it.
      const [next] = missing
      const until = next?.first ?? Infinity
      if (PROGRAMS) {
        if (next) return
        film.waits = false
      } else if (film.waits && film.at! < until) {
        // As it stands still already, it goes on when all others will be in time, if they keep coming as they did.
        const pace = file.got / (performance.now() - file.since + SETTLE_MS)
        for (const { first, end } of missing) if (end - file.got > ((pace * 1000) / info.frameRate) * (first - film.at!)) return
        film.waits = false
        animation.refresh()
      }
      film.until = until
      // Painter-images.ts may have waited for all.
      if (!next) animation.refresh()
      if (!film.waits) done()
    }
    file.heard = look
    const readImage = (image: (typeof all)[0], data: BlobPart) => {
      const { w = 0, h = 0, index } = image
      const load = async () => {
        if (!PROGRAMS) image.resize = () => {}
        const tries: ReturnType<typeof decode>[] = []
        // A phone that is short of memory or whose screen goes off can fail or never answer.
        for (let ms = PATIENCE_MS; alive(); ms *= 2) {
          const late = new Promise<void>((done) => setTimeout(done, ms))
          // A shared Response identifies the same bytes. Only share work in progress: a hung attempt must not block a retry.
          const key = `${index}/${scale()}`
          const work = pending.get(key) ?? decode(engine, data, w, h, scale)
          pending.set(key, work)
          tries.push(work)
          const got = await Promise.race([Promise.any(tries).catch(() => late), late])
          if (pending.get(key) === work) pending.delete(key)
          if (got && alive()) {
            engine.put(film, index, got.pixels)
            const first = missing.delete(image)
            if (!PROGRAMS) {
              film.changed = true
              if (!first && missing.size) animation.refresh()
              const { n, width, height } = got
              image.resize = () => { if (n !== level(width, height, w, h, scale() || 0)) load().catch(lose) }
              image.resize()
            }
            break
          }
          if (ms === PATIENCE_MS * 4) console.warn(`bloddie: image ${index} can't be decoded yet`)
        }
        look()
      }
      load().catch(lose)
    }
    const lose = (error: Error) => {
      film.lost = error
      fail(error)
      animation.refresh()
    }
    const read = async () => {
      for (const image of all) readImage(image, await file.part(image.start, image.end))
    }
    read().catch(lose)
  })
  return []
}
