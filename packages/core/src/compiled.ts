/**
 * Animations compiled for a player without an engine: whether those of a page can be, what draws them, and which files
 * the page needs for it. Knows nothing about bundlers.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateRawSync } from 'node:zlib'
import { buildFor, BUILDS, partsOf } from '../../tiny/parts.ts'
import { convert } from './apart.ts'
import type { Film } from './convert.ts'
import { asksToCompile, type Attributes, type Backend, type Render } from './elements.ts'
import { mention, type Said } from './scripts.ts'

/** A file for them, packed as they read it, or why there is none. */
export type Compiled = { film: Film; problem?: undefined } | { film?: undefined; problem: string }

/** What all animations of a page are played with that are not CSS. */
export type Plan = { backend: Backend; build: string; films: Film[]; notes: (string | undefined)[] } | { backend: 'engine'; reasons: string[] }

const dist = fileURLToPath(new URL('../dist/', import.meta.url))
/** The page's side of the player and its element, a worker for each backend, and the wasm of each build. */
export const runtime = (backend: Backend, build: string) => ({ page: `${dist}compiled/page.js`, worker: `${dist}compiled/${backend}.js`, wasm: `${dist}compiled/${build}.wasm` })

let version: string | undefined
const hashOf = (...parts: (string | Uint8Array)[]) => parts.reduce((hash, part) => hash.update(part), createHash('sha256')).digest('hex').slice(0, 16)

/** Compiles a file, or takes what an earlier build has left in `cache`. It can take seconds. */
export async function compile(file: string, source: Uint8Array, cache: string): Promise<Compiled> {
  version ??= hashOf(readFileSync(`${dist}precompile.wasm`), readFileSync(fileURLToPath(import.meta.url)))
  const load = (path: string) => (/^https?:/.test(path) ? undefined : readFile(join(dirname(file), path)).catch(() => undefined))
  const kept = join(cache, `${hashOf(source, version)}.json`)
  try {
    const { images, data, facts, problem } = JSON.parse(readFileSync(kept, 'utf8'))
    // Images in files of their own can change without the animation.
    if ((await Promise.all(Object.entries(images).map(async ([path, hash]) => hashOf((await load(path)) ?? '') === hash))).every(Boolean)) {
      return problem ? { problem } : { film: { data: Buffer.from(data, 'base64'), facts } }
    }
  } catch {
    // The first time.
  }
  const images: Record<string, string> = {}
  let done: Compiled
  try {
    const { film, filmProblem } = await convert(source, {
      film: true,
      load: async (path) => {
        const image = await load(path)
        images[path] = hashOf(image ?? '')
        return image
      },
    })
    done = film ? { film: { ...film, data: deflateRawSync(film.data, { level: 9 }) } } : { problem: filmProblem! }
  } catch (error) {
    done = { problem: (error as Error).message }
  }
  mkdirSync(cache, { recursive: true })
  // Another build may read it meanwhile.
  writeFileSync(`${kept}.${process.pid}`, JSON.stringify({ images, ...(done.film ? { data: Buffer.from(done.film.data).toString('base64'), facts: done.film.facts } : { problem: done.problem }) }))
  renameSync(`${kept}.${process.pid}`, kept)
  return done
}

/** What only the live player has. Any of it in the scripts of a page that reach for its animations counts. */
const LIVE = [
  [/\bsetSlot\b/, 'setSlot()'],
  [/\bthemes?\b/, 'a theme'],
  [/\bwarnings\b/, 'its warnings'],
  [/\.src\s*=(?!=)|\bsetAttribute\(\s*["'`]src\b/, 'another src'],
] as const

const find = (code: string) => LIVE.find(([rule]) => rule.test(code))?.[1]

/** Why the scripts of a page need the live player for these elements. */
export function scriptNeeds({ code, engine }: Pick<Said, 'code' | 'engine'>, all: Attributes[]) {
  // One of the script's own would be a second one on the page.
  if (engine.length) return `a script needs it: ${engine[0]}`
  if (/<bloddie-player|\bcreateElement\(\s*["'`]bloddie-player/.test(code)) return 'a script needs it: it makes a player'
  const live = all.some((attributes) => mention(code, attributes)) && find(code)
  return live ? `a script needs it for ${live}` : undefined
}

/** The same for an element, without a look at the file. */
function attributesNeed(attributes: Attributes) {
  if (attributes.render === 'engine') return 'as asked'
  if (attributes.theme) return 'it has a theme'
  const live = find(Object.keys(attributes).filter((name) => /^on/.test(name)).map((name) => attributes[name]).join('\n'))
  return live && `its handlers need it for ${live}`
}

interface Page {
  /** What the plugin is told to use for elements that do not say. */
  render: Render
  /** Why the page needs the engine anyway, whatever is in its files. */
  needs: string | undefined
}

/**
 * Decides for all animations of a page together, because two players would cost more than either: where one needs the
 * engine, all get it, and where one needs the rasterizer, no canvas is worth its download.
 */
export async function plan(all: { name: string; attributes: Attributes; compile(): Promise<Compiled> }[], { render, needs }: Page): Promise<Plan> {
  const engine = (who: number, why: string): Plan => ({ backend: 'engine', reasons: all.map((_, i) => (i === who || who < 0 ? why : `${all[who]!.name} on the same page needs the engine: ${why}`)) })
  if (needs) return engine(-1, needs)
  // All that is quick first.
  for (const [i, { attributes }] of all.entries()) {
    const why = attributesNeed(attributes) ?? (render === 'engine' && !asksToCompile(attributes) ? 'the option says so' : undefined)
    if (why) return engine(i, why)
  }
  const films: Film[] = []
  for (const [i, { compile }] of all.entries()) {
    const { film, problem } = await compile()
    if (!film) return engine(i, problem)
    films.push(film)
  }
  return { ...together(films, all.map(({ attributes }) => (asksToCompile(attributes) ? attributes.render : render) as Backend)), films }
}

/** One player for some files: where one needs the rasterizer, all get it. */
export function together(films: Film[], wanted: Backend[]) {
  const notes = films.map(({ facts }, i) => (wanted[i] === 'canvas' ? canvasProblem(facts) : undefined))
  if (wanted.every((backend) => backend === 'canvas') && !notes.some(Boolean)) return { backend: 'canvas' as Backend, build: 'clock', notes }
  return { backend: 'raster' as Backend, build: buildFor(...films.map(({ facts }) => facts)), notes: notes.map((note, i) => note ?? (wanted[i] === 'canvas' ? 'another animation needs the rasterizer' : undefined)) }
}

/** The builds with everything, for development. */
export const FULL = { raster: 'all', canvas: 'clock' }
/** Whether a build can play a file. */
export const plays = (build: string, { facts }: Film) => build === 'clock' ? !canvasProblem(facts) : partsOf(facts).every((part) => BUILDS[build]!.includes(part))

/**
 * Up to how much of each the browser's 2D canvas gets. By what differed in Chromium, Firefox or Safari, or took them too
 * long, over a corpus of 321 files: 75 have more. `area` and `layers` are for one frame, in canvases that get painted.
 */
const CANVAS: Record<string, [number, string]> = {
  blur: [0, 'it has a blur, which Safari cannot draw'],
  cut: [0, 'it cuts shapes out of others, which Firefox draws differently'],
  blend: [0, 'it has blend modes'],
  shadow: [0, 'it has shadows, which Safari draws differently'],
  clip: [60, 'it has too many clips'],
  layers: [12, 'it has too many layers with an opacity or a matte'],
  area: [5, 'it paints too much'],
  draw: [1500, 'it has too many shapes'],
}

/** Why the browser's canvas would show a file wrongly, or too slowly. */
export const canvasProblem = (facts: Film['facts']): string | undefined => Object.entries(CANVAS).find(([name, [most]]) => (facts[name] ?? 0) > most)?.[1][1]
