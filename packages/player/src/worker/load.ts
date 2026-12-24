/** Downloads: the engine, the animations and the code only some of them need. */
import { compile, get } from '../download.ts'
import type { Core, Exports } from './engine.ts'
import { hints, moduleUrls, PARSE, TEXT } from './modules.ts'

const coreUrl = new URL('./engine.wasm', import.meta.url)

/**
 * Parts of the worker itself that are rarely needed. Their addresses go through `new URL` as well, so that
 * bundlers copy the files, and build.ts marks the import so that they leave it alone. A plain import of the
 * name is an error in Vite before version 8, which makes a worker one file.
 */
const script = (url: URL) => import(url.href)
export const loadFonts = (): Promise<typeof import('./fonts.ts')> => script(new URL('./fonts.js', import.meta.url))
export const loadImages = (): Promise<typeof import('./images.ts')> => script(new URL('./images.js', import.meta.url))

export type Part = keyof typeof moduleUrls
export const parts = Object.keys(moduleUrls) as Part[]

/** Follows the bits of the modules in what a compiled animation says it takes. */
const IMAGES = 1 << 16

/** A file without a module it needs is better than one that keeps waiting for it. */
const MODULE_TIMEOUT_MS = 10_000

const compiled = new Map<string, Promise<WebAssembly.Module>>()
/** Takes the engine from the page, or nothing if it could not get it. */
export let give: (core: WebAssembly.Module | undefined) => void
const given = new Promise<WebAssembly.Module | undefined>((done) => (give = done))

/** The promise kept under `key`, or a new one. A failed one is forgotten, so that the next caller tries again. */
export function once<K, V>(kept: Map<K, Promise<V>>, key: K, make: () => Promise<V>): Promise<V> {
  let promise = kept.get(key)
  if (!promise) {
    kept.set(key, (promise = make()))
    promise.catch(() => kept.delete(key))
  }
  return promise
}

const load = (url: string) => once(compiled, url, () => compile(url))

/** Modules of a `wasmUrl` of its own are next to that. */
const urlOf = (part: Part, wasmUrl: string | undefined) => (wasmUrl ? new URL(`./${part}.wasm`, wasmUrl) : moduleUrls[part]).href

/**
 * Starts the downloads that a file, or its URL, seems to need. The engine knows better, but only once it is
 * there itself. On a first visit this saves a round trip; later the modules are there already.
 */
export function foresee(content: string, wasmUrl: string | undefined, lean: boolean) {
  // The URL of a compiled animation can end with what it takes.
  const known = Number(/\.blo#(\d+)$/.exec(content)?.[1])
  parts.forEach((part, i) => {
    // Only the lean core lacks the parser.
    if ((part !== 'parse' || lean) && (known ? known & (1 << i) : hints[part]?.test(content))) load(urlOf(part, wasmUrl)).catch(() => {})
  })
  // Most text needs both.
  if (known & TEXT || hints.text!.test(content)) loadFonts().catch(() => {})
  if (known & IMAGES || /"p":\s*"[^"]/.test(content)) loadImages().catch(() => {})
}

/** A new engine instance. */
export async function instantiate(wasmUrl: string | undefined): Promise<Core> {
  const url = wasmUrl ?? coreUrl.href
  const core = await once(compiled, url, async () => (await given) ?? compile(url))
  const { exports } = await WebAssembly.instantiate(core)
  // Modules import from a namespace named after their build. The names in it are short and mean something
  // else in every build, so a module from another one, out of some cache, must not fit.
  const build = new TextDecoder().decode(WebAssembly.Module.customSections(core, 'build')[0])
  return {
    has: WebAssembly.Module.customSections(core, 'parse').length ? PARSE : 0,
    exports: exports as unknown as Exports,
    async extend(part) {
      const late = new Promise<never>((_, reject) => setTimeout(reject, MODULE_TIMEOUT_MS, new Error('timed out')))
      await WebAssembly.instantiate(await Promise.race([load(urlOf(part, wasmUrl)), late]), { [build]: exports })
    },
  }
}

/** The byte before a compiled animation that is deflated: hosts do not compress files they do not know. */
const PACKED = 0xb2

export async function unpack(data: Uint8Array): Promise<Uint8Array> {
  if (data[0] !== PACKED) return data
  const packed = new Blob([data.subarray(1) as Uint8Array<ArrayBuffer>]).stream()
  return new Uint8Array(await new Response(packed.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())
}

const files = new Map<string, Promise<Uint8Array>>()
const users = new Map<string, number>()

/** The bytes at a URL, downloaded once for all animations that hold them. Pair with `release`. */
export function acquire(url: string): Promise<Uint8Array> {
  users.set(url, (users.get(url) ?? 0) + 1)
  return once(files, url, async () => unpack(new Uint8Array(await (await get(url)).arrayBuffer())))
}

export function release(url: string) {
  const left = users.get(url)! - 1
  users.set(url, left)
  if (!left) files.delete(url)
}
