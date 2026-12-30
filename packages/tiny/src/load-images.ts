/** The load.ts of builds with images, whose worker has that part in it, and plays animations while they arrive. */
import { get } from '../../player/src/download.ts'
import { once, take } from '../../player/src/worker/load.ts'
import * as images from './images.ts'

export { expect, give, once, bit, loadFilm, loadActs } from '../../player/src/worker/load.ts'
export { foresee, instantiate, loadFonts, loadMachine, loadScore, parts } from './load.ts'
export const loadImages = async () => images

/** After so long without a byte a download is not coming any more. */
const SILENCE_MS = 10_000

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/**
 * The bytes at `url`, of which `body` are the first. It goes on where it broke off or fell silent, as downloads do when a
 * phone sleeps, with growing pauses. What a server says is final: only that is a plain Error.
 */
function steady(url: string, body: ReadableStream<Uint8Array>) {
  let from: ReadableStreamDefaultReader<Uint8Array> | undefined = body.getReader()
  let [got, skip, pause] = [0, 0, 500]
  return new ReadableStream<Uint8Array>({
    async pull(to) {
      for (;;) {
        try {
          from ??= (await get(url)).body!.getReader()
          const next = await Promise.race([from.read(), sleep(SILENCE_MS)])
          if (!next) throw new TypeError()
          if (!next.value) return to.close()
          const rest = next.value.subarray(skip)
          skip -= next.value.length - rest.length
          got += rest.length
          if (rest.length) return to.enqueue(rest)
        } catch (error) {
          if ((error as Error)?.constructor === Error) throw error
          from?.cancel().catch(() => {})
          from = undefined
          skip = got
          await sleep(pause)
          pause *= 2
        }
      }
    },
    cancel: () => from?.cancel(),
  })
}

const files = new Map<string, Promise<Response>>()
const users = new Map<string, number>()

/** The file at a URL, downloaded once for all animations that hold it. Pair with `release`. */
export function acquire(url: string): Promise<Response> {
  users.set(url, (users.get(url) ?? 0) + 1)
  return once(files, url, async () => new Response(steady(url, new Response(((await take(url)) as BodyInit | undefined) ?? (await get(url)).body).body!)))
}

export function release(url: string) {
  const left = users.get(url)! - 1
  users.set(url, left)
  if (left) return
  files.get(url)?.then((it) => it.body!.cancel()).catch(() => {})
  files.delete(url)
}
