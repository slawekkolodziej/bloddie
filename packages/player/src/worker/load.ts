/** Downloads: the engine, the animations and the code only some of them need. */
import type { Core, Exports } from './engine.ts'

// Written out one by one: bundlers look for exactly this expression.
const coreUrl = new URL('./engine.wasm', import.meta.url)
/** The modules only some files need, in the order of their bits in `bl_needs`. */
const moduleUrls = {
  shapes: new URL('./shapes.wasm', import.meta.url),
  fx: new URL('./fx.wasm', import.meta.url),
  text: new URL('./text.wasm', import.meta.url),
  zip: new URL('./zip.wasm', import.meta.url),
  warp: new URL('./warp.wasm', import.meta.url),
  expr: new URL('./expr.wasm', import.meta.url),
}

/**
 * Parts of the worker itself that are rarely needed. Their addresses go through `new URL` as well, so that
 * bundlers copy the files, and build.ts marks the import so that they leave it alone. A plain import of the
 * name is an error in Vite before version 8, which makes a worker one file.
 */
const load = (url: URL) => import(url.href)
export const loadFonts = (): Promise<typeof import('./fonts.ts')> => load(new URL('./fonts.js', import.meta.url))
export const loadImages = (): Promise<typeof import('./images.ts')> => load(new URL('./images.js', import.meta.url))

export type Part = keyof typeof moduleUrls
export const parts = Object.keys(moduleUrls) as Part[]

/** A file without a module it needs is better than one that keeps waiting for it. */
const MODULE_TIMEOUT_MS = 10_000

const compiled = new Map<string, Promise<WebAssembly.Module>>()

async function get(url: string, init?: RequestInit) {
  const response = await fetch(url, init)
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response
}

/** The promise kept under `key`, or a new one. A failed one is forgotten, so that the next caller tries again. */
export function once<K, V>(kept: Map<K, Promise<V>>, key: K, make: () => Promise<V>): Promise<V> {
  let promise = kept.get(key)
  if (!promise) {
    kept.set(key, (promise = make()))
    promise.catch(() => kept.delete(key))
  }
  return promise
}

const compile = (url: string, init?: RequestInit) =>
  once(compiled, url, async () => {
    const response = await get(url, init)
    // Compiling while downloading needs the right content type, which not every static host sends.
    return /^application\/wasm/.test(response.headers.get('content-type') ?? '')
      ? WebAssembly.compileStreaming(response)
      : WebAssembly.compile(await response.arrayBuffer())
  })

/** A new engine instance. With a `wasmUrl` of its own, its modules are next to that. */
export async function instantiate(wasmUrl: string | undefined): Promise<Core> {
  const core = await compile(wasmUrl ?? coreUrl.href)
  const { exports } = await WebAssembly.instantiate(core)
  // Modules import from a namespace named after their build. The names in it are short and mean something
  // else in every build, so a module from another one, out of some cache, must not fit.
  const build = new TextDecoder().decode(WebAssembly.Module.customSections(core, 'build')[0])
  return {
    exports: exports as unknown as Exports,
    async extend(part) {
      const url = wasmUrl ? new URL(`./${part}.wasm`, wasmUrl) : moduleUrls[part]
      await WebAssembly.instantiate(await compile(url.href, { signal: AbortSignal.timeout(MODULE_TIMEOUT_MS) }), { [build]: exports })
    },
  }
}

interface File {
  users: number
  bytes: Promise<Uint8Array>
}

const files = new Map<string, File>()

/** The bytes at a URL, downloaded once for all animations that hold them. Pair with `release`. */
export function acquire(url: string): File {
  let file = files.get(url)
  if (!file) {
    file = { users: 0, bytes: get(url).then(async (response) => new Uint8Array(await response.arrayBuffer())) }
    files.set(url, file)
    // The next animation tries again.
    file.bytes.catch(() => files.delete(url))
  }
  file.users++
  return file
}

export function release(url: string, file: File) {
  if (!--file.users && files.get(url) === file) files.delete(url)
}
