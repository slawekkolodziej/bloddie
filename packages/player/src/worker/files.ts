/** Downloads shared by the Lottie and Rive workers. */
import { compile, get, insist } from '../download.ts'
import { filmMask, type Given } from '../protocol.ts'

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

const files = new Map<string, Promise<Uint8Array | Response>>()
const users = new Map<string, number>()

/** The bytes at a URL, downloaded once for all animations that hold them. Pair with `release`. */
export function acquire(url: string) {
  users.set(url, (users.get(url) ?? 0) + 1)
  return once(files, url, async () => {
    if (MAIN && Number(filmMask(url)) & 64) return get(url)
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
