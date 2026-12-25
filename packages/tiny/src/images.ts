/**
 * Images of compiled files, for builds that have any. A file brings them last, one after the other in the order in which
 * they are needed, and says for each from which frame on. So playing begins before all are there. Where one is missing
 * when its time comes, time stands still until it is there, as in the engine.
 */
import { Cmd } from '../../player/src/protocol.ts'
import type { Animation } from '../../player/src/worker/animation.ts'
import type { Engine, Film } from './engine.ts'
import { headOf, moreOf } from './head.ts'

/**
 * So much longer than it has a download is taken to have been going on: the first packets come at once and say nothing of
 * the others. Of 129 files with more than one image, 22 to 26 stop on the way without a rule for when to begin. With
 * this one it was at most 1, and they begin 10 to 20% later, which is still in half the time that all of it takes.
 */
const SETTLE_MS = 100

/** Reads a stream piece by piece. */
function reader(stream: ReadableStream<Uint8Array>) {
  const from = stream.getReader()
  let rest = new Uint8Array()
  return {
    /** When it began to come, how many bytes have, and how many of those were taken. */
    since: 0,
    got: 0,
    used: 0,
    /** Hears of all that come. */
    heard: () => {},
    /** The next `n` bytes, or with `Infinity` all that are left. */
    async take(n: number) {
      const parts = [rest]
      for (let size = rest.length; size < n; ) {
        const { value } = await from.read()
        if (!value) {
          if (n < Infinity) throw new Error('The file ends too early')
          break
        }
        this.since ||= performance.now()
        parts.push(value as Uint8Array<ArrayBuffer>)
        size += value.length
        this.got += value.length
        this.heard()
      }
      const all = new Uint8Array(await new Blob(parts).arrayBuffer())
      rest = all.subarray(n)
      this.used += n
      return all.subarray(0, n)
    },
    stop: () => void from.cancel().catch(() => {}),
  }
}

export interface Streamed extends Film {
  from: ReturnType<typeof reader>
  /** How many bytes each image has, and from which frame on it is needed, counted from the first. */
  sizes: number[]
  times: number[]
  /** The frame it is at, or nothing if it may be another by now. */
  at: number | undefined
  /** From which frame on it lacks an image, and why that will never come. */
  until: number
  lost: Error | undefined
  /** It should be at a frame that lacks one, and time stands still. */
  waits: boolean
}

const words = (bytes: Uint8Array) => [...new Uint32Array(bytes.slice().buffer)]

export const withImages = <T extends new (...all: any[]) => Engine<any>>(Base: T) =>
  class extends Base {
    override waits = false

    protected override async read(stream: ReadableStream) {
      const from = reader(stream)
      const start = await from.take(40)
      const { count, streams, ...head } = headOf(start)
      const data = new Uint8Array(await new Blob([start, await from.take(streams[4]! - 40)]).arrayBuffer())
      const times = words(await from.take(count * 4)).map((time) => time / 64)
      const more = moreOf(await from.take(count ? words(await from.take(4))[0]! : Infinity))
      return {
        ...head,
        data,
        more: { ...more, images: count },
        film: { from, times, sizes: words(data.subarray(40, streams[0])), at: 0, until: count ? 0 : Infinity, lost: undefined, waits: !!count },
      }
    }

    /** Takes an image. */
    put(_film: Streamed, _index: number, _image: ImageBitmap) {}

    override unload(film: Streamed) {
      film.from.stop()
      super.unload(film)
    }

    override command(film: Streamed, ...rest: [cmd: number, a?: number, b?: number]) {
      film.at = undefined
      super.command(film, ...rest)
    }

    override tick(film: Streamed, now: number) {
      if (film.waits) this.command(film, Cmd.Leave)
      const bits = super.tick(film, now)
      film.at = this.frame - film.info.firstFrame
      return bits
    }

    /** Whether it is at a frame that lacks an image. */
    lacking(film: Streamed) {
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
      return !this.lacking(film) && super.render(film, ...rest)
    }
  }

/** Reads the images, and answers once the first frame can be drawn. Those after it come while it plays. */
export async function show(animation: Animation, engine: InstanceType<ReturnType<typeof withImages>>, film: Streamed, count: number, _: unknown, alive: () => boolean): Promise<string[]> {
  const { from, sizes, times, info } = film
  const start = from.used
  const missing = new Set(times.keys())
  await new Promise<void>((done, fail) => {
    const look = () => {
      if (!alive()) return done(from.stop())
      // They come in order, but need not decode in it.
      const [next = count] = missing
      const until = times[next] ?? Infinity
      if (film.waits) {
        if (film.lost) return fail(film.lost), animation.refresh()
        if (film.at! >= until) return
        // It stands still already, so it goes on when all others will be in time, if they keep coming as they did.
        const pace = from.got / (performance.now() - from.since + SETTLE_MS)
        let end = start
        for (let i = 0; i < count; i++) {
          end += sizes[i]!
          if (missing.has(i) && (end - from.got) / pace > ((times[i]! - film.at!) / info.frameRate) * 1000) return
        }
        film.waits = false
        done(animation.refresh())
      }
      film.until = until
    }
    const lose = (error: Error) => {
      film.lost = error
      look()
    }
    from.heard = look
    const read = async () => {
      for (let i = 0; i < count; i++) {
        createImageBitmap(new Blob([await from.take(sizes[i]!)]))
          .then((image) => {
            if (!alive()) return
            engine.put(film, i, image)
            missing.delete(i)
            look()
          })
          .catch(lose)
      }
    }
    read().catch(lose)
  })
  return []
}
