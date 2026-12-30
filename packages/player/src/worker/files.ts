/** Downloads shared by the Lottie and Rive workers. */
import { compile, get, insist } from '../download.ts'
import { filmMask, rivMask, type Given } from '../protocol.ts'

export const compiled = new Map<string, Promise<WebAssembly.Module>>()
/** What the page downloads for the worker. */
const coming = new Map<string, Promise<Given | undefined>>()
const arrivals = new Map<string, (what: Given | undefined) => void>()
export const expect = (url: string) => coming.set(url, new Promise((done) => arrivals.set(url, done)))
export const give = (url: string, what: Given | undefined) => arrivals.get(url)!(what)

/** What the page has for a URL, once, or nothing. */
export function take(url: string) {
  const what = coming.get(url)
  coming.delete(url)
  return what
}

/**
 * The promise kept under `key`, or a new one. A failed one is forgotten, so that the next caller tries again. `keep` is
 * for who asks before anybody needs it: for so many milliseconds the answer of a server is remembered, so that an engine
 * that takes longer to arrive hears it instead of asking again.
 */
export function once<K, V>(kept: Map<K, Promise<V>>, key: K, make: () => Promise<V>, keep?: number): Promise<V> {
  let promise = kept.get(key)
  if (!promise) kept.set(key, (promise = insist(make)))
  promise.catch((error) => setTimeout(() => kept.get(key) === promise && kept.delete(key), error.constructor === Error ? keep : 0))
  return promise
}

/** The first module may already have arrived from the page. */
export const coreAt = (url: string) => once(compiled, url, async () => (await take('') as WebAssembly.Module | undefined) ?? compile(url))

/** After so long without a byte a download is not coming any more. */
const SILENCE_MS = 10_000
const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/** Resumable stream for compiled animations with streamed images. */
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

const files = new Map<string, Promise<Uint8Array | Response>>()
const users = new Map<string, number>()

/** The bytes at a URL, downloaded once for all animations that hold them. Pair with `release`. */
export function acquire(url: string) {
  users.set(url, (users.get(url) ?? 0) + 1)
  return once(files, url, async () => {
    if (MAIN && ((filmMask(url) ?? rivMask(url) ?? 0) & 64)) {
      const given = (await take(url)) as BodyInit | undefined
      const body = new Response(given ?? (await get(url)).body).body!
      return new Response(url.startsWith('data:') ? body : steady(url, body))
    }
    return new Uint8Array(((await take(url)) as ArrayBuffer | undefined) ?? (await (await get(url)).arrayBuffer()))
  })
}

export function release(url: string) {
  users.set(url, users.get(url)! - 1)
  if (users.get(url)) return
  users.delete(url)
  if (MAIN) files.get(url)?.then(data => data instanceof Response ? data.body?.cancel() : undefined).catch(() => {})
  files.delete(url)
}
