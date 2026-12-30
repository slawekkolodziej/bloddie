/**
 * Animations compiled for a player without an engine: whether those of a page can be, what draws them, and which files
 * the page needs for it. Knows nothing about bundlers.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateRawSync } from 'node:zlib'
import { BASE, fileOf, levelOf } from '../../tiny/levels.ts'
import { ACTING, buildFor, BUILDS, hasImages, hasSlots, isActing, partsOf, plain, workerOf } from '../../tiny/parts.ts'
import { canvasProblem, workerFor } from './program.ts'
export { canvasProblem, rivPlayer, rivPlays } from './program.ts'
import type { Colors, ConvertOptions, Film, Paint, Riv } from './convert.ts'
import { isRiv } from './attributes.ts'
import type { FontFile, FontUse } from './fonts.ts'
import { convert, keep } from './disk.ts'
import { rivBytes } from './compiler.ts'
import { asksToCompile, isActed, type Attributes, type Backend, type Render } from './elements.ts'
import { about, escaped, ownScripts, placeOf, slashes, type About, type Said } from './scripts.ts'

/** A file for them, packed as they read it, or why there is none, and what fonts it needs that did not come with it. */
export type Compiled = ({ film: Film; problem?: undefined } | { film?: undefined; problem: string }) & { fonts?: FontUse[]; riv?: Riv }

/** Between the name of a file and its reason, for all others there. */
export const OTHER = ' on the same page needs the engine: '

/** What all animations of a page are played with that are not CSS. */
export type Plan = { backend: Backend; build: string; compiled: Compiled[]; notes: (string | undefined)[] } | { backend: 'engine'; compiled: Compiled[]; reasons: string[] }

const dist = slashes(fileURLToPath(new URL('../dist/', import.meta.url)))
/** What controls CSS, the page's side of the player and its element, also with a place for what auto.ts decides, a worker for each backend, and the wasm of each build. */
export const runtime = (build: string, sound = false) => {
  const acts = isActing(build) ? ACTING : ''
  const suffix = sound ? '-sound' : ''
  return {
    css: `${dist}compiled/css.js`, page: `${dist}compiled/page${acts}${suffix}.js`, films: `${dist}compiled/films${acts}${suffix}.js`, worker: `${dist}compiled/${workerOf(build)}${suffix}.js`, wasm: `${dist}compiled/${plain(build).replace(/^clock.*/, 'clock')}.wasm`,
    /** For files with a state machine: what the worker loads when the first of them starts. Their URLs go behind that of the wasm, with a `#` before each. */
    acts: acts ? [`${dist}compiled/acts.js`, `${dist}compiled/rig.wasm`] : [],
  }
}

/** The same for programs of .riv files: `acts-` or `reel-`, for files with state machines or without, and what draws them. */
export const rivRuntime = (build: string, sound = false) => {
  const script = (path: string) => dist + (sound ? path.replace(/\.js$/, '-sound.js') : path)
  return { page: script('riv/page.js'), gate: `${dist}riv/gate.js`, worker: script(workerFor(build)), wasm: `${dist}riv/${build}.wasm` }
}
/** With everything, for development. */
// Development servers can receive a marked import after the worker starts.
export const RIV_FULL = 'acts-full-mark'

/** Whether a page or a build with these two players gets them as the base and patches: see docs/decisions/0012-patches.md. Not where the browser draws. */
export const lends = (compiled: string | undefined, riv: string | undefined) => !!compiled && !!riv && !!levelOf(compiled) && !!levelOf(riv)

/**
 * JavaScript that gives one of two such players to the page, in the place of the download of its finished build: packages/tiny/src/level.ts. It runs before
 * the player starts. `whole` is code for the URL of the finished build, and `at` gives code for the URL of one of our files. `eager` is code that says
 * whether the downloads start at once. The value of the statement is `whole`. `known`: the function is there already, from the other player.
 */
export function lend(kind: 'compiled' | 'riv', builds: Record<'compiled' | 'riv', string>, whole: string, at: (path: string) => string, eager = '0', known = false) {
  const level = levelOf(builds[kind])!
  const code = readFileSync(`${dist}levels/lend.js`, 'utf8').trim().replace(/;$/, '')
  // Only compiled Lottie files can play with the base alone.
  const alone = kind === 'riv' && levelOf(builds.compiled) === BASE
  return `(${known ? '' : `${code},`}bloddieLevel("bloddieEarly${kind === 'riv' ? 'Riv' : ''}",${whole},${at(`${dist}levels/${fileOf(BASE)}`)},${level === BASE ? '""' : at(`${dist}levels/${fileOf(level)}`)},${at(`${dist}levels/patch.js`)},${eager},${+alone}))`
}

let version: string | undefined
let rivVersion: string | undefined
const hashOf = (...parts: (string | Uint8Array)[]) => parts.reduce((hash, part) => hash.update(part), createHash('sha256')).digest('hex').slice(0, 16)

/** Compiles a file, or takes what an earlier build has left in `cache`. It can take seconds. */
export async function compile(source: Uint8Array, cache: string, { load, paint, progress }: { load: NonNullable<ConvertOptions['load']>; paint?: Paint; progress?: ConvertOptions['progress'] }, files: FontFile[] = [], colors: Colors = {}): Promise<Compiled> {
  version ??= hashOf(readFileSync(`${dist}precompile.wasm`), readFileSync(fileURLToPath(import.meta.url)))
  const riv = isRiv(source)
  if (riv) rivVersion ??= hashOf(version, rivBytes())
  const listed = hashOf(JSON.stringify(files))
  const kept = join(cache, `${hashOf(source, riv ? rivVersion! : version, JSON.stringify(riv ? [colors.machine, colors.sound] : [colors.slots, colors.theme, colors.sound, colors.machine]))}.json`)
  try {
    const { images, data, score, audio, facts, stiff, unacted, problem, fonts, among, riv } = JSON.parse(readFileSync(kept, 'utf8'))
    if (riv?.program?.score) riv.program.score = Buffer.from(riv.program.score, 'base64')
    // Images in files of their own can change without the animation, and so can fonts.
    if ((among ?? listed) === listed && (await Promise.all(Object.entries(images).map(async ([path, hash]) => hashOf((await load(path)) ?? '') === hash))).every(Boolean)) {
      return { ...(problem ? { problem } : { film: { data: Buffer.from(data, 'base64'), facts, ...(score && { score: Buffer.from(score, 'base64'), audio }), ...(unacted && { unacted }), ...(stiff && { stiff }) } }), ...(fonts && { fonts }), ...(riv && { riv: { ...riv, ...(riv.program && { program: { ...riv.program, data: Buffer.from(riv.program.data, 'base64') } }) } }) }
    }
  } catch {
    // The first time.
  }
  const images: Record<string, string> = {}
  let done: Compiled
  /** For text that needs fonts, all that there were. */
  let among: string | undefined
  try {
    const { film, filmProblem, fonts, riv } = await convert(source, {
      film: true,
      progress,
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
    const packed = (film: Film): Film => ({ ...film, data: deflateRawSync(film.data, { level: 9 }) })
    done = { ...(film ? { film: packed(film) } : { problem: filmProblem! }), ...(fonts?.length && { fonts }), ...(riv && { riv: { ...riv, ...(riv.program && { program: packed(riv.program) }) } }) }
  } catch (error) {
    done = { problem: (error as Error).message, ...(riv && { riv: { acts: false, problem: (error as Error).message } }) }
  }
  const score = done.film?.score && Buffer.from(done.film.score).toString('base64')
  const program = done.riv?.program
  const cached = program && { ...program, data: Buffer.from(program.data).toString('base64'), score: program.score && Buffer.from(program.score).toString('base64') }
  keep(kept, JSON.stringify({ images, among, score, audio: done.film?.audio, fonts: done.fonts, ...(done.riv && { riv: { ...done.riv, program: cached } }), ...(done.film ? { data: Buffer.from(done.film.data).toString('base64'), facts: done.film.facts, stiff: done.film.stiff, unacted: done.film.unacted } : { problem: done.problem }) }))
  return done
}

/** What only the live player has. Any of it in scripts that may be about an animation counts. */
const LIVE = [
  [/\bwarnings\b/g, 'info.warnings'],
  [/\bstateMachine\w*|\bstate-machine\b/g, 'a state machine'],
  [/\.src\s*=(?!=)|\.setAttribute\(\s*["'`]src\b/g, 'a new src'],
] as const

/**
 * Whether a word about state machines in a script asks for nothing that a compiled file lacks. Names of events never do. The methods for a machine
 * that runs don't if the tag says which one that is: the build has put it into the file. A script that chooses one itself gets the engine.
 */
function harmless(code: string, text: string, index: number, attributes?: Attributes) {
  if (text === 'state-machine' && /[?&]$/.test(code.slice(0, index))) return true
  const called = /^\s*\(/.test(code.slice(index + text.length))
  // An import can select its machine in another module or in the manifest.
  if (/^stateMachine(Stop|SetInput|FireEvent)$/.test(text) && called) return !attributes || isActed(attributes)
  return /^stateMachine[A-Z]/.test(text) && !(text === 'stateMachineStart' && called)
}

const find = (code: string, attributes?: Attributes) => LIVE.find(([rule, what]) => [...code.matchAll(rule)].some(({ 0: text, index }) => what !== 'a state machine' || !harmless(code, text, index, attributes)))?.[1]

const handlersOf = (attributes: Attributes) => Object.keys(attributes).filter((name) => /^on/.test(name)).map((name) => attributes[name]).join('\n')

/** What the scripts of a page say that may be about the colors of an animation, and its colors. */
export function colorsOf({ scripts }: Pick<Said, 'scripts'>, attributes: Attributes) {
  const all: About[] = [{ name: 'the page', who: 'a handler of its own', code: handlersOf(attributes), imports: [] }, ...about(scripts, attributes)]
  const slots = all.some(({ code }) => /\b(setSlot|themes?)\b/.test(code))
  return { about: all, colors: { ...(attributes.theme && { theme: attributes.theme }), ...(slots && { slots }) } satisfies Colors }
}

/** The first argument of each call of `setSlot()`, if it is written there. */
const slotsSet = (code: string) => [...code.matchAll(/\bsetSlot\b(?:\s*\(\s*(["'`])((?:(?!\1)[^$\\])*)\1)?/g)].map(([, , name]) => name)

/**
 * Whether the code of an app may change the colors of what it imports. There is no telling which it means, so all of it
 * counts, but a theme in the import says that this one stays.
 */
export const opens = (code: string, { slots, theme }: Colors) => !!slots || (theme ? /\bsetSlot\b/ : /\b(setSlot|themes?)\b/).test(code)

const COLORS = 'compiled files can only change solid colors that are not animated'

/** What an app wants of its compiled imports that only the engine can do: `problem` if it is sure, and what may not work as a warning. */
export function asksTooMuch(films: Film[], code: string) {
  const names = slotsSet(code)
  return films.map(({ stiff }) => {
    if (!stiff) return {}
    // Another animation may have one for colors with that name.
    const slot = stiff.slots.find((slot) => names.includes(slot) && !films.some((it) => it.stiff?.colors.includes(slot)))
    if (slot !== undefined) return { problem: `a script changes its slot "${slot}", and ${COLORS}` }
    const maybe = names.includes(undefined) ? stiff.slots[0] : stiff.slots.find((slot) => names.includes(slot))
    return maybe === undefined ? {} : { warning: `can't change its slot "${maybe}" with setSlot(): ${COLORS}` }
  })
}

/** Who needs the live player, and which line says so. */
const needs = (it: About, why: string, at: number, text: string) => `${it.who} needs the engine ${why} (${placeOf(it, at, text)})`

/** What every player has, but CSS does not. */
const NOT_CSS = [
  [/\bsegment\b|\bsetSegment\b/, 'a segment'],
  [/\bmarkers\b/, 'markers'],
  [/\bframeRate\b|\bframe-rate\b/, 'a frame rate'],
  [/\bfit\b["'`]?\s*[:=,]\s*["'`{(]*fill\b/, 'fit="fill"'],
  [/\bplayer\??\.canvas\b|\bshadowRoot\b/, 'its canvas'],
  [/\binfo\??\.background\b/, 'info.background'],
] as const

/** Why scripts that may be about an animation need more than CSS and what controls that. */
export function cssNeeds(about: About[], { stiff }: Pick<Film, 'stiff'>, stays?: string) {
  for (const it of about) {
    for (const [rule, what] of NOT_CSS) {
      const found = rule.exec(it.code)
      if (found) return needs(it, `for ${what}`, found.index, found[0]).replace('the engine', 'a player')
    }
  }
  return stiffness({ stiff } as Film, about, stays)?.replace('the engine', 'a player')
}

/** Why scripts need the live player for an animation, by the slots and themes that change more than its colors. `stays`: its theme does. */
export function stiffness({ stiff }: Film, about: About[], stays?: string) {
  if (!stiff) return
  for (const it of about) {
    const names = slotsSet(it.code)
    const slot = stiff.slots.find((slot) => names.some((name) => name === undefined || name === slot))
    if (slot !== undefined) return needs(it, `for setSlot(): the slot "${slot}" is not only for solid colors`, it.code.search(/\bsetSlot\b/), 'setSlot')
  }
  for (const it of stiff.themes.length && !stays ? about : []) {
    // Only one that has its name in the script is known to be another.
    const rest = it.code.replace(/\btheme["'`]?\s*[,:=]\s*(["'`])((?:(?!\1)[^$\\])*)\1|\bremoveAttribute\(\s*(["'`])theme\3/g, (text, _, name) => (stiff.themes.includes(name) ? text : ' '.repeat(text.length)))
    const found = /\bthemes?\b/.exec(rest)
    if (found) return needs(it, `for the theme "${stiff.themes[0]}", which changes more than colors`, found.index, found[0])
  }
}

/** Something that is evidently no player, by how a script gets it. */
const MADE = String.raw`(?:[\w$]+\??\.)*(?:new\s+(?:Image|Audio)\b(?:\s*\([^()]*\))?|createElement\(\s*["'\`](?!bloddie-player)[\w-]+["'\`]\s*\)|(?<by>querySelector(?:All)?|closest|getElementById)\(\s*(?<quote>["'\`])(?<what>(?:(?!\k<quote>)[^\\$])*)\k<quote>\s*\))`
const MADE_BEFORE = new RegExp(`${MADE}[?!]*$`)
const MADE_AFTER = new RegExp(`^\\s*(?:null\\b|undefined\\b|${MADE})(?!\\s*[.?|&[(])`)

/** Whether a selector is for other elements than this one, or than any player. What it says about attributes and states is not known here. */
function isOther({ groups: { by, what } = {} }: RegExpExecArray, attributes?: Attributes) {
  if (what === undefined) return true
  const { id, class: classes = '' } = attributes ?? {}
  if (by === 'getElementById') return !!attributes && what !== id
  return what.replace(/\[[^\]]*\]|:[\w-]+(\([^()]*\))?/g, '').split(',').every((selector) => {
    const last = selector.trim().split(/[\s>+~]+/).at(-1)!
    const tag = /^[\w-]+/.exec(last)?.[0]
    return (tag && tag !== 'bloddie-player') || (!!attributes && [...last.matchAll(/([.#])([\w-]+)/g)].some(([, kind, name]) => (kind === '#' ? name !== id : !classes.split(/\s+/).includes(name!))))
  })
}

/** Whether what is right before `at` in the code is evidently something else than this animation, such as an image. */
function isAnother(code: string, at: number, attributes?: Attributes) {
  const before = code.slice(Math.max(0, at - 300), at)
  const made = MADE_BEFORE.exec(before)
  if (made) return isOther(made, attributes)
  const name = /([\w$]+)[?!]?$/.exec(before)?.[1]
  if (!name) return false
  // An element is `this` in functions that listen to it.
  if (name === 'this') return /\bconstructor\s*\((?:(?!\bfunction\b)[^])*$/.test(code.slice(0, at))
  const it = `(?<![\\w$])${escaped(name)}(?![\\w$])`
  let known = false
  // for each of some that are others
  const rest = code.replace(new RegExp(`${MADE}\\]?\\)?\\.(?:forEach|map)\\(\\s*(?:function\\s*)?\\(?\\s*${it}`, 'g'), (...all) => {
    const other = isOther({ groups: all.at(-1) } as unknown as RegExpExecArray, attributes)
    known ||= other
    return other ? '' : all[0]
  })
  // As a parameter it can be anything, and so whatever else it is.
  if (new RegExp(`${it}\\s*=>|(?<!\\b(?:if|for|while|switch)\\s*)\\([^()]*${it}[^()]*\\)\\s*(?:=>|\\{)`).test(rest)) return false
  for (const { 0: text, index } of rest.matchAll(new RegExp(`${it}(?:\\s*=(?![=>])|\\s*:|\\s+of\\b)`, 'g'))) {
    const made = MADE_AFTER.exec(rest.slice(index + text.length, index + text.length + 300))
    if (!made || !isOther(made, attributes)) return false
    known = true
  }
  return known
}

/** JSX and the templates of Vue are such calls by now. */
const MAKES = /<bloddie-player|\b(?:\w*(?:createElement\w*|createBlock|createVNode|jsxs?|jsxDEV)|h)\)?\(\s*["'`]bloddie-player["'`]/

/** Why the scripts of a page need the live player for these elements. */
export function scriptNeeds({ scripts, engine }: Pick<Said, 'scripts' | 'engine'>, all: Attributes[]) {
  // One of the script's own would be a second one on the page.
  if (engine.length) return `a script needs the engine: ${engine[0]}`
  for (const it of scripts) {
    const made = MAKES.exec(it.code)
    if (made) return needs({ ...it, who: it.name }, 'because it creates a <bloddie-player>', made.index, 'bloddie-player')
  }
  for (const attributes of all) {
    for (const it of about(scripts, attributes)) {
      const why = liveNeed(it, attributes)
      if (why) return why
    }
  }
}

/** Why a script needs the live player for an animation, or for any if there are no attributes to tell. */
function liveNeed(it: About, attributes?: Attributes, plain = attributes?.src?.endsWith('.json')) {
  for (const [rule, what] of LIVE) {
    // For what is compiled there are none to read.
    if (!attributes && what === 'info.warnings') continue
    // Such a file has none, so this is about another animation.
    if (plain && what === 'a state machine') continue
    for (const { 0: text, index } of it.code.matchAll(rule)) {
      if (what === 'a new src' && isAnother(it.code, index, attributes)) continue
      if (what === 'a state machine' && harmless(it.code, text, index, attributes)) continue
      const whose = /[\w$]*$/.exec(it.code.slice(Math.max(0, index - 100), index))![0]
      return needs(it, `for ${what}`, index - whose.length, whose + text)
    }
  }
}

/** The first URL that may be an animation for our components: not what is imported, also by `import.meta.glob()`, or fetched. */
function urlIn(code: string) {
  for (const { 0: end, index } of code.matchAll(/\.(?:json|lottie)(?:\?[^"'`\s\\]{0,200})?["'`]/g)) {
    const before = code.slice(Math.max(0, index - 300), index)
    const start = before.lastIndexOf(end.at(-1)!)
    const text = before.slice(start) + end
    const imported = /\b(?:from|import|require|fetch|get)\s*\(?\s*$/.test(before.slice(0, Math.max(0, start))) || /^\s*:\s*(?:\(\)|__vite)/.test(code.slice(index + end.length, index + end.length + 30))
    if (!imported && !/\n|[?&]bloddie\b/.test(text)) return { text, index: index + end.length - text.length }
  }
}

/** Why an app needs the live player for what it imports without a word about that. Nobody can tell what its code means, so all of it counts. */
export function appNeeds(said: Said) {
  const why = scriptNeeds(said, [])
  if (why) return why
  for (const script of ownScripts(said)) {
    const it = { ...script, who: script.name }
    const url = urlIn(it.code)
    const live = url ? needs(it, 'for a URL that may be an animation', url.index, url.text) : liveNeed(it, undefined, said.rivs.length > 0 && said.auto.every(({ path }) => path.endsWith('.json')))
    if (live) return live
  }
}

/** The same for an element, without a look at the file. */
export function attributesNeed(attributes: Attributes) {
  if (attributes.render === 'engine') return 'you asked for engine'
  const live = find(handlersOf(attributes), attributes)
  return live && `its event handlers need the engine for ${live}`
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
  const engine = (who: number, why: string): Plan => ({ backend: 'engine', compiled, reasons: all.map((_, i) => (i === who || who < 0 ? why : `${all[who]!.name}${OTHER}${why}`)) })
  if (needs) return engine(-1, needs)
  // All that is quick first.
  for (const [i, { attributes }] of all.entries()) {
    const why = attributesNeed(attributes) ?? (render === 'engine' && !asksToCompile(attributes) ? 'the option "render" is "engine"' : undefined)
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
  const acts = films.some(({ facts }) => facts.acted)
  const notes = films.map(({ facts }, i) => (wanted[i] !== 'canvas' ? undefined : acts ? (facts.acted ? 'its state machine needs "raster"' : 'an animation with a state machine on the page needs "raster"') : canvasProblem(facts)))
  if (wanted.every((backend) => backend === 'canvas') && !notes.some(Boolean)) return { backend: 'canvas' as Backend, build: `clock${films.some(({ facts }) => facts.image) ? '-images' : ''}${films.some(({ facts }) => facts.slots) ? '-slots' : ''}`, notes }
  return { backend: 'raster' as Backend, build: buildFor(...films.map(({ facts }) => facts)), notes: notes.map((note, i) => note ?? (wanted[i] === 'canvas' ? 'another animation on the page needs "raster"' : undefined)) }
}

/** The builds with everything, for development. */
export const FULL = { raster: 'all-slots', canvas: 'clock-images-slots' }
/** Whether a build can play a file. */
export const plays = (build: string, { facts }: Film) => /^clock/.test(build) ? !canvasProblem(facts) && (!facts.slots || hasSlots(build)) && (!facts.image || hasImages(build)) : (!facts.acted || isActing(build)) && partsOf(facts).every((part) => BUILDS[plain(build)]!.includes(part))
