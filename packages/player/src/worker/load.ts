/** Downloads: the engine, the animations and the code only some of them need. */
import type { Core, Exports } from './engine.ts'
import { moduleUrls } from './modules.ts'

const coreUrl = new URL('./engine.wasm', import.meta.url)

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

const files = new Map<string, Promise<Uint8Array>>()
const users = new Map<string, number>()

/** The bytes at a URL, downloaded once for all animations that hold them. Pair with `release`. */
export function acquire(url: string): Promise<Uint8Array> {
  users.set(url, (users.get(url) ?? 0) + 1)
  return once(files, url, async () => new Uint8Array(await (await get(url)).arrayBuffer()))
}

export function release(url: string) {
  const left = users.get(url)! - 1
  users.set(url, left)
  if (!left) files.delete(url)
}
