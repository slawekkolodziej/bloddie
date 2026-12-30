/** Downloads: the engine, the animations and the code only some of them need. */
import { compile, get, insist } from '../download.ts'
import type { Given } from '../protocol.ts'
import type { Core, Exports } from './engine.ts'
import { hints, moduleUrls } from './modules.ts'

const coreUrl = /* @__PURE__ */ new URL('./engine.wasm', import.meta.url)

/**
 * Parts of the worker itself that are rarely needed. Their addresses go through `new URL` as well, so that
 * bundlers copy the files, and build.ts marks the import so that they leave it alone. A plain import of the
 * name is an error in Vite before version 8, which makes a worker one file.
 */
const script = (url: URL) => import(url.href)
export const loadFonts = (): Promise<typeof import('./fonts.ts')> => script(new URL('./fonts.js', import.meta.url))
export const loadImages = (): Promise<typeof import('./images.ts')> => script(new URL('./images.js', import.meta.url))
export const loadMachine = (): Promise<typeof import('./machine.ts')> => script(new URL('./machine.js', import.meta.url))
export const loadScore = (): Promise<typeof import('./score.ts')> => script(new URL('./score.js', import.meta.url))

const urls = /* @__PURE__ */ Object.assign({}, moduleUrls, {
  gradients: /* @__PURE__ */ new URL('./gradients.wasm', import.meta.url),
  outlines: /* @__PURE__ */ new URL('./outlines.wasm', import.meta.url),
  original: /* @__PURE__ */ new URL('./original.wasm', import.meta.url),
  film: /* @__PURE__ */ new URL('./film.wasm', import.meta.url),
})
export type Part = keyof typeof urls
export const parts = /* @__PURE__ */ Object.keys(urls) as Part[]
// Bits 10 through 19 are reserved for the compiler. See dlist.blood.
export const bit = (part: Part) => 1 << (parts.indexOf(part) + (part in moduleUrls ? 0 : 10))
export const loadFilm = (): Promise<typeof import('./film.ts')> => script(new URL('./film.js', import.meta.url))
export const loadActs = (): Promise<typeof import('../../../tiny/src/acts.ts')> => script(new URL('./acts.js', import.meta.url))

/**
 * A file without a module it needs is better than one that keeps waiting for it. This is a third of the wait: when the
 * screen of a phone was off, a timer is due at once, and then the others still give the module its time.
 */
const MODULE_TIMEOUT_MS = 3000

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

/** Resolves to the same time, so that another pause can follow with `then(pause)`. */
const pause = (ms: number) => new Promise<number>((done) => setTimeout(done, ms, ms))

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

const load = (url: string, keep?: number) => once(compiled, url, async () => ((await take(url)) as WebAssembly.Module | undefined) ?? compile(url), keep)

/** Modules of a `wasmUrl` of its own are next to that. */
const urlOf = (part: Part, wasmUrl: string | undefined) => (wasmUrl ? new URL(`./${part}.wasm`, wasmUrl) : urls[part]).href

/**
 * Starts the downloads that a file, or its URL, seems to need. The engine knows better, but only once it is
 * there itself. On a first visit this saves a round trip; later the modules are there already.
 */
export function foresee(content: string, wasmUrl: string | undefined) {
  for (const part of parts) if (part in hints && hints[part as keyof typeof hints]?.test(content)) load(urlOf(part, wasmUrl), 3 * MODULE_TIMEOUT_MS)
  // Most text needs both.
  if (hints.text!.test(content)) loadFonts().catch(() => {})
  if (hints.images!.test(content)) loadImages().catch(() => {})
}

/** A new engine instance. */
export async function instantiate(wasmUrl: string | undefined): Promise<Core> {
  const url = wasmUrl ?? coreUrl.href
  const core = await once(compiled, url, async () => ((await take('')) as WebAssembly.Module | undefined) ?? compile(url))
  const { exports } = await WebAssembly.instantiate(core)
  // Modules import from a namespace named after their build. The names in it are short and mean something
  // else in every build, so a module from another one, out of some cache, must not fit.
  const build = new TextDecoder().decode(WebAssembly.Module.customSections(core, 'build')[0])
  return {
    exports: exports as unknown as Exports,
    async extend(part) {
      const module = await Promise.race([load(urlOf(part, wasmUrl)), pause(MODULE_TIMEOUT_MS).then(pause).then(pause)])
      if (!(module instanceof WebAssembly.Module)) throw new Error('timeout')
      return WebAssembly.instantiate(module, { [build]: exports })
    },
  }
}

const files = new Map<string, Promise<Uint8Array>>()
const users = new Map<string, number>()

/** The bytes at a URL, downloaded once for all animations that hold them. Pair with `release`. */
export function acquire(url: string): Promise<Uint8Array> {
  users.set(url, (users.get(url) ?? 0) + 1)
  return once(files, url, async () => new Uint8Array(((await take(url)) as ArrayBuffer | undefined) ?? (await (await get(url)).arrayBuffer())))
}

export function release(url: string) {
  users.set(url, users.get(url)! - 1)
  if (!users.get(url)) files.delete(url)
}
