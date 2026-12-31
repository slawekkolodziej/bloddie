/** Downloads: the engine, the animations and the code only some of them need. */
import { compile } from '../download.ts'
import { filmMask, rivMask } from '../protocol.ts'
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
const BITS: Record<string, number> = {
  lines: 1 << 21,
  drawings: (1 << 19) | (1 << 20) | (1 << 23),
  images: 64 | (1 << 25),
  reel: 1 << 28,
  acts: (1 << 28) | (1 << 29),
  original: 1 << 30,
}
// Bits 10 through 18 are reserved for the compiler (see dlist.blood). Renderer and reader modules live on bits 19..30.
export const bit = (part: Part): number => BITS[part] ?? 1 << parts.indexOf(part)
export const loadFilm = (): Promise<typeof import('./film.ts')> => script(new URL('./film.js', import.meta.url))
export const loadReel = (): Promise<typeof import('./reel.ts')> => script(new URL('./reel.js', import.meta.url))
export const loadTranslate = (): Promise<typeof import('./translate.ts')> => script(new URL('./translate.js', import.meta.url))
export const loadActs = (): Promise<typeof import('../../../tiny/src/acts.ts')> => script(new URL('./acts.js', import.meta.url))

/** Translator wasm and its on-demand parts, declared here so bundlers rewrite and emit them alongside worker.js. */
export const rivUrls = [
  /* @__PURE__ */ new URL('./riv.wasm', import.meta.url),
  /* @__PURE__ */ new URL('./riv-text.wasm', import.meta.url),
  /* @__PURE__ */ new URL('./riv-layouts.wasm', import.meta.url),
  /* @__PURE__ */ new URL('./riv-data.wasm', import.meta.url),
  /* @__PURE__ */ new URL('./riv-nested.wasm', import.meta.url),
  /* @__PURE__ */ new URL('./riv-sound.wasm?no-inline', import.meta.url),
  /* @__PURE__ */ new URL('./riv-watermark.wasm?no-inline', import.meta.url),
]

/**
 * A file without a module it needs is better than one that keeps waiting for it. This is a third of the wait: when the
 * screen of a phone was off, a timer is due at once, and then the others still give the module its time.
 */
const MODULE_TIMEOUT_MS = 3000

/** Resolves to the same time, so that another pause can follow with `then(pause)`. */
const pause = (ms: number) => new Promise<number>((done) => setTimeout(done, ms, ms))

export const compileWasm = (url: string, keep?: number) => once(compiled, url, async () => ((await take(url)) as WebAssembly.Module | undefined) ?? compile(url), keep)
const load = compileWasm

/** Modules of a `wasmUrl` of its own are next to that. */
const urlOf = (part: Part, wasmUrl: string | undefined) => (wasmUrl ? new URL(`./${part}.wasm`, wasmUrl) : urls[part]).href

const allHints: Record<string, RegExp | undefined> = {
  ...hints,
  lines: /"ty":\s*"(st|gs|tm)"/,
  drawings: /"ty":\s*"(gf|gs)"|"tt":\s*[1-4]|"bm":\s*[1-9]|"masksProperties":\s*\[|"refId":\s*"/,
}

/** Adds required base modules (+lines for shapes/text/reel, +drawings for fx/warp/images, +reel for acts, +zip for machine, +warp for rare). */
export function expand(m: number): number {
  if (m & 512) m |= 16
  if (m & 256) m |= 8
  if (m & (1 << 29)) m |= BITS.reel!
  if (m & (1 | 4 | 16 | BITS.reel!)) m |= BITS.lines!
  if (m & (2 | 16 | BITS.images!)) m |= BITS.drawings!
  return m
}

/**
 * Starts the downloads that a file, or its URL, seems to need. The engine knows better, but only once it is
 * there itself. On a first visit this saves a round trip; later the modules are there already.
 */
export const FILM_PARTS = BITS.lines! | BITS.drawings! | BITS.images! | 2 | (1 << 26)
export const RICH_FILM = 64 | 128 | 256 | 512

export function foresee(content: string, wasmUrl: string | undefined) {
  let m = 0
  const riv = MAIN ? rivMask(content) : undefined
  const film = MAIN && riv === undefined ? filmMask(content) : undefined
  if (riv !== undefined) {
    loadReel().catch(() => {})
    m = riv | bit('reel')
  } else if (film !== undefined) {
    if (film & RICH_FILM) loadFilm().catch(() => {})
    m = film & FILM_PARTS
  } else if (MAIN && /\.riv([?#]|$)/i.test(content)) {
    loadTranslate().catch(() => {})
    loadReel().catch(() => {})
    load(wasmUrl ? new URL('./riv.wasm', wasmUrl).href : rivUrls[0]!.href, 3 * MODULE_TIMEOUT_MS).catch(() => {})
    m = bit('reel')
  } else {
    for (const part of parts) if (allHints[part]?.test(content)) m |= bit(part)
  }
  m = expand(m)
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
    wasmUrl,
    async extend(part) {
      const module = await Promise.race([load(urlOf(part, wasmUrl)), pause(MODULE_TIMEOUT_MS).then(pause).then(pause)])
      if (!(module instanceof WebAssembly.Module)) throw new Error('timeout')
      return WebAssembly.instantiate(module, { [build]: exports })
    },
  }
}
