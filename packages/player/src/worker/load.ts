/** Downloads: the engine, the animations and the code only some of them need. */
import { compile } from '../download.ts'
import { compiled, coreAt, once, take } from './files.ts'
export { acquire, expect, give, once, release } from './files.ts'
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
  lines: /* @__PURE__ */ new URL('./lines.wasm', import.meta.url),
  drawings: /* @__PURE__ */ new URL('./drawings.wasm', import.meta.url),
  original: /* @__PURE__ */ new URL('./original.wasm', import.meta.url),
  reel: /* @__PURE__ */ new URL('./reel.wasm', import.meta.url),
  acts: /* @__PURE__ */ new URL('./acts.wasm', import.meta.url),
})
export type Part = keyof typeof urls
export const parts = /* @__PURE__ */ Object.keys(urls) as Part[]
// Bits 10 through 18 are reserved for the compiler (see dlist.blood). Renderer and reader modules live on bits 19..30.
export const bit = (part: Part): number =>
  part === 'lines' ? 1 << 21
  : part === 'drawings' ? (1 << 19) | (1 << 20) | (1 << 23)
  : part === 'images' ? 64 | (1 << 25)
  : part === 'reel' ? 1 << 28
  : part === 'acts' ? (1 << 28) | (1 << 29)
  : part === 'original' ? 1 << 30
  : 1 << parts.indexOf(part)
export const loadFilm = (): Promise<typeof import('./film.ts')> => script(new URL('./film.js', import.meta.url))
export const loadReel = (): Promise<typeof import('./reel.ts')> => script(new URL('./reel.js', import.meta.url))
export const loadActs = (): Promise<typeof import('../../../tiny/src/acts.ts')> => script(new URL('./acts.js', import.meta.url))

/**
 * A file without a module it needs is better than one that keeps waiting for it. This is a third of the wait: when the
 * screen of a phone was off, a timer is due at once, and then the others still give the module its time.
 */
const MODULE_TIMEOUT_MS = 3000

/** Resolves to the same time, so that another pause can follow with `then(pause)`. */
const pause = (ms: number) => new Promise<number>((done) => setTimeout(done, ms, ms))

const load = (url: string, keep?: number) => once(compiled, url, async () => ((await take(url)) as WebAssembly.Module | undefined) ?? compile(url), keep)

/** Modules of a `wasmUrl` of its own are next to that. */
const urlOf = (part: Part, wasmUrl: string | undefined) => (wasmUrl ? new URL(`./${part}.wasm`, wasmUrl) : urls[part]).href

const allHints: Record<string, RegExp | undefined> = {
  ...hints,
  lines: /"ty":\s*"(st|gs|tm)"/,
  drawings: /"ty":\s*"(gf|gs)"|"tt":\s*[1-4]|"bm":\s*[1-9]|"masksProperties":\s*\[|"refId":\s*"/,
}

/**
 * Starts the downloads that a file, or its URL, seems to need. The engine knows better, but only once it is
 * there itself. On a first visit this saves a round trip; later the modules are there already.
 */
export function foresee(content: string, wasmUrl: string | undefined) {
  let m = 0
  for (const part of parts) if (allHints[part]?.test(content)) m |= bit(part)
  if (m & 21) m |= bit('lines')
  if (m & 18) m |= bit('drawings')
  if (m) for (const part of parts) if (m & bit(part)) load(urlOf(part, wasmUrl), 3 * MODULE_TIMEOUT_MS)
  if (m & 4) loadFonts().catch(() => {})
  if (m & 64) loadImages().catch(() => {})
}

/** A new engine instance. */
export async function instantiate(wasmUrl: string | undefined): Promise<Core> {
  const url = wasmUrl ?? coreUrl.href
  const core = await coreAt(url)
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
