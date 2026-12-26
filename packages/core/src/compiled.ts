/**
 * Animations compiled for a player without an engine: whether those of a page can be, what draws them, and which files
 * the page needs for it. Knows nothing about bundlers.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateRawSync } from 'node:zlib'
import { buildFor, BUILDS, hasImages, hasSlots, partsOf, workerOf } from '../../tiny/parts.ts'
import { convert } from './apart.ts'
import type { Colors, ConvertOptions, Film, Paint } from './convert.ts'
import type { FontFile, FontUse } from './fonts.ts'
import { keep } from './images.ts'
import { asksToCompile, isActed, type Attributes, type Backend, type Render } from './elements.ts'
import { mention, slashes, type Said } from './scripts.ts'

/** A file for them, packed as they read it, or why there is none, and what fonts it needs that did not come with it. */
export type Compiled = ({ film: Film; problem?: undefined } | { film?: undefined; problem: string }) & { fonts?: FontUse[] }

/** What all animations of a page are played with that are not CSS. */
export type Plan = { backend: Backend; build: string; compiled: Compiled[]; notes: (string | undefined)[] } | { backend: 'engine'; compiled: Compiled[]; reasons: string[] }

const dist = slashes(fileURLToPath(new URL('../dist/', import.meta.url)))
/** The page's side of the player and its element, a worker for each backend, and the wasm of each build. */
export const runtime = (build: string) => ({ page: `${dist}compiled/page.js`, worker: `${dist}compiled/${workerOf(build)}.js`, wasm: `${dist}compiled/${build.replace(/^clock.*/, 'clock')}.wasm` })

let version: string | undefined
const hashOf = (...parts: (string | Uint8Array)[]) => parts.reduce((hash, part) => hash.update(part), createHash('sha256')).digest('hex').slice(0, 16)

/** Compiles a file, or takes what an earlier build has left in `cache`. It can take seconds. */
export async function compile(source: Uint8Array, cache: string, { load, paint }: { load: NonNullable<ConvertOptions['load']>; paint?: Paint }, files: FontFile[] = [], colors: Colors = {}): Promise<Compiled> {
  version ??= hashOf(readFileSync(`${dist}precompile.wasm`), readFileSync(fileURLToPath(import.meta.url)))
  const listed = hashOf(JSON.stringify(files))
  const kept = join(cache, `${hashOf(source, version, ...(colors.slots || colors.theme ? [JSON.stringify([colors.slots, colors.theme])] : []))}.json`)
  try {
    const { images, data, facts, stiff, problem, fonts, among } = JSON.parse(readFileSync(kept, 'utf8'))
    // Images in files of their own can change without the animation, and so can fonts.
    if ((among ?? listed) === listed && (await Promise.all(Object.entries(images).map(async ([path, hash]) => hashOf((await load(path)) ?? '') === hash))).every(Boolean)) {
      return { ...(problem ? { problem } : { film: { data: Buffer.from(data, 'base64'), facts, ...(stiff && { stiff }) } }), ...(fonts && { fonts }) }
    }
  } catch {
    // The first time.
  }
  const images: Record<string, string> = {}
  let done: Compiled
  /** For text that needs fonts, all that there were. */
  let among: string | undefined
  try {
    const { film, filmProblem, fonts } = await convert(source, {
      film: true,
      fonts: files,
      ...colors,
      ...(paint && { paint }),
      load: async (path) => {
        const image = await load(path)
        images[path] = hashOf(image ?? '')
        return image
      },
    })
    if (fonts) among = listed
    done = { ...(film ? { film: { ...film, data: deflateRawSync(film.data, { level: 9 }) } } : { problem: filmProblem! }), ...(fonts?.length && { fonts }) }
  } catch (error) {
    done = { problem: (error as Error).message }
  }
  keep(kept, JSON.stringify({ images, among, fonts: done.fonts, ...(done.film ? { data: Buffer.from(done.film.data).toString('base64'), facts: done.film.facts, stiff: done.film.stiff } : { problem: done.problem }) }))
  return done
}

/** What only the live player has. Any of it in the scripts of a page that reach for its animations counts. */
const LIVE = [
  [/\bwarnings\b/, 'its warnings'],
  [/\bstateMachine|\bstate-machine\b/, 'a state machine'],
  [/\.src\s*=(?!=)|\bsetAttribute\(\s*["'`]src\b/, 'another src'],
] as const

const find = (code: string) => LIVE.find(([rule]) => rule.test(code))?.[1]

const handlersOf = (attributes: Attributes) => Object.keys(attributes).filter((name) => /^on/.test(name)).map((name) => attributes[name]).join('\n')

/** What the scripts of a page say that may be about the colors of an animation, and its colors. */
export function colorsOf({ code }: Pick<Said, 'code'>, attributes: Attributes) {
  const about = [handlersOf(attributes), mention(code, attributes) ? code : ''].join('\n')
  const slots = /\b(setSlot|themes?)\b/.test(about)
  return { about, colors: { ...(attributes.theme && { theme: attributes.theme }), ...(slots && { slots }) } satisfies Colors }
}

/** The first argument of each call of `setSlot()`, if it is written there. */
const slotsSet = (code: string) => [...code.matchAll(/\bsetSlot\b(?:\s*\(\s*(["'`])((?:(?!\1)[^$\\])*)\1)?/g)].map(([, , name]) => name)

/**
 * Whether the code of an app may change the colors of what it imports. There is no telling which it means, so all of it
 * counts, but a theme in the import says that this one stays.
 */
export const opens = (code: string, { slots, theme }: Colors) => !!slots || (theme ? /\bsetSlot\b/ : /\b(setSlot|themes?)\b/).test(code)

/** What an app wants of its compiled imports that only the engine can do: `problem` if it is sure, and what may not work as a warning. */
export function asksTooMuch(films: Film[], code: string) {
  const names = slotsSet(code)
  return films.map(({ stiff, facts }) => {
    if (facts.acts) return { warning: 'plays without the state machine that it starts with' }
    if (!stiff) return {}
    // Another animation may have one for colors with that name.
    const slot = stiff.slots.find((slot) => names.includes(slot) && !films.some((it) => it.stiff?.colors.includes(slot)))
    if (slot !== undefined) return { problem: `a script sets its slot "${slot}", which is not only for colors that never change` }
    const maybe = names.includes(undefined) ? stiff.slots[0] : stiff.slots.find((slot) => names.includes(slot))
    return maybe === undefined ? {} : { warning: `keeps its slot "${maybe}" as it is, whatever setSlot() says: it is not only for colors that never change` }
  })
}

/** Why scripts need the live player for an animation, by the slots and themes that change more than its colors. */
export function stiffness({ stiff }: Film, about: string) {
  if (!stiff) return
  const names = slotsSet(about)
  const slot = stiff.slots.find((slot) => names.some((name) => name === undefined || name === slot))
  if (slot !== undefined) return `a script needs it for setSlot(), as the slot "${slot}" is not only for colors that never change`
  // Only one that has its name in the script is known to be another.
  const rest = about.replace(/\btheme["'`]?\s*[,:=]\s*(["'`])((?:(?!\1)[^$\\])*)\1|\bremoveAttribute\(\s*(["'`])theme\3/g, (text, _, name) => (stiff.themes.includes(name) ? text : ''))
  if (stiff.themes.length && /\bthemes?\b/.test(rest)) return `a script needs it for the theme "${stiff.themes[0]}", which changes more than colors`
}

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
  if (isActed(attributes)) return 'a state machine plays it'
  const live = find(handlersOf(attributes))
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
  const compiled: Compiled[] = []
  const engine = (who: number, why: string): Plan => ({ backend: 'engine', compiled, reasons: all.map((_, i) => (i === who || who < 0 ? why : `${all[who]!.name} on the same page needs the engine: ${why}`)) })
  if (needs) return engine(-1, needs)
  // All that is quick first.
  for (const [i, { attributes }] of all.entries()) {
    const why = attributesNeed(attributes) ?? (render === 'engine' && !asksToCompile(attributes) ? 'the option says so' : undefined)
    if (why) return engine(i, why)
  }
  for (const [i, { compile }] of all.entries()) {
    const it = await compile()
    compiled.push(it)
    if (!it.film) return engine(i, it.problem)
  }
  return { ...together(compiled.map(({ film }) => film!), all.map(({ attributes }) => (asksToCompile(attributes) ? attributes.render : render) as Backend)), compiled }
}

/** One player for some files: where one needs the rasterizer, all get it. */
export function together(films: Film[], wanted: Backend[]) {
  const notes = films.map(({ facts }, i) => (wanted[i] === 'canvas' ? canvasProblem(facts) : undefined))
  if (wanted.every((backend) => backend === 'canvas') && !notes.some(Boolean)) return { backend: 'canvas' as Backend, build: `clock${films.some(({ facts }) => facts.image) ? '-images' : ''}${films.some(({ facts }) => facts.slots) ? '-slots' : ''}`, notes }
  return { backend: 'raster' as Backend, build: buildFor(...films.map(({ facts }) => facts)), notes: notes.map((note, i) => note ?? (wanted[i] === 'canvas' ? 'another animation needs the rasterizer' : undefined)) }
}

/** The builds with everything, for development. */
export const FULL = { raster: 'all-slots', canvas: 'clock-images-slots' }
/** Whether a build can play a file. */
export const plays = (build: string, { facts }: Film) => /^clock/.test(build) ? !canvasProblem(facts) && (!facts.slots || hasSlots(build)) && (!facts.image || hasImages(build)) : partsOf(facts).every((part) => BUILDS[build]!.includes(part))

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
export const canvasProblem = (facts: Film['facts']): string | undefined =>
  facts.slots && facts.image ? 'it has images, and slots that change' : Object.entries(CANVAS).find(([name, [most]]) => (facts[name] ?? 0) > most)?.[1][1]
