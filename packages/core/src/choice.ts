/** What can become of an animation, by itself, and what a build says about it. Knows no bundler and no page. */
import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { autos, SOUND } from './auto.ts'
import { ask, atEnd, canAsk, isEditable, session, type Offer, type Terminal } from './ask.ts'
import { convert } from './apart.ts'
import { asksTooMuch, compile, FULL, opens, RIV_FULL, rivPlayer, together } from './compiled.ts'
import { hasSlots } from '../../tiny/parts.ts'
import type { Colors, Moment } from './convert.ts'
import { fontFiles, missingFonts, systemFonts, textIn, type FontFile, type Fonts, type FontUse, type Letters, type Saving } from './fonts.ts'
import { whole } from './beside.ts'
import { loader, shrinker } from './images.ts'
import { ACTS, ends, isActed, needsEngine, segmentOf, wantsSound, type Attributes, type Backend, type Render } from './elements.ts'
import { kb, prepare, type Limits, type Prepared } from './prepare.ts'
import { isRivFile, momentOf } from './attributes.ts'
import { machineOf, type RivImport } from './scripts.ts'
import { busy } from './busy.ts'

export interface BloddieOptions {
  /** `false` leaves out the pictures of first frames. */
  still?: boolean | Partial<Limits>
  /** When an animation becomes elements that only CSS moves, if it can: `false` is never, except with `render="css"`. */
  css?: boolean | Partial<CssLimits>
  /**
   * What plays the others, where `render` on the element does not say. `'raster'`, the default, and `'canvas'` play files
   * that the build has compiled, with Bloddie's rasterizer or the browser's 2D canvas. `'engine'` is the live player,
   * which both leave the pages to that need it.
   */
  render?: Render
  /**
   * PNG and JPEG images in animations get smaller: without loss as WebP where that is about as small, else as AVIF of this
   * quality, 80 if it is left out. `'lossless'` never takes the second, and `false` leaves them alone.
   */
  images?: Images
  /**
   * Fonts for text that has no outlines in the animation: a font file or a folder, or `path` with several and
   * `allowSystemFonts` for those of the machine that builds. With them such text can be compiled, and without the
   * engine draws it. They are never loaded from the web, and another font never takes the place of one that is missing.
   */
  fonts?: Fonts
}

export type { Fonts } from './fonts.ts'

/** The quality of those that may lose something, only without any loss, or none at all. */
export type Images = number | 'lossless' | false

export interface CssLimits {
  /** Bytes of gzip that one animation may add to a page, and that all of them may. */
  most: number
  page: number
  /** How many elements it may take. */
  elements: number
  /** How much they may cover together, in times of the picture. */
  area: number
}

const STILL: Limits = { inline: 4096, most: 40_000 }
/**
 * The engine takes about 70 KB before the first animation moves, but none of them in the way of the page. So CSS has to
 * stay far below that. Each element costs a layer, in memory and with every frame, where the engine has one canvas.
 */
const CSS: CssLimits = { most: 10_240, page: 30_720, elements: 25, area: 8 }

const QUALITY = 80

export interface Host {
  /** The folder of the project. */
  root: string
  /** Where compiled files are kept from one build to the next. */
  cache: string
  /** How the plugin is written in a config, for advice. */
  call: string
  warn(text: string): void
  /** For what is no problem. It has to show at once, not when the build ends. */
  say(text: string): void
}

/** What the report says about a file that plays without the engine. */
export const SILENT = ', without sound'
/** What the report says about slots. */
export const FIXED = ', slots can\'t change'

export type Choices = ReturnType<typeof choices>

/** Keeps what came of a file as long as its content is the same. */
function kept<T>(make: (file: string, source: Buffer, ...more: any[]) => Promise<T>) {
  const all = new Map<string, { source: Buffer; it: Promise<T> }>()
  return (file: string, ...more: unknown[]) => {
    const key = file + JSON.stringify(more)
    const source = readFileSync(file)
    let known = all.get(key)
    if (!known?.source.equals(source)) all.set(key, (known = { source, it: make(file, source, ...more) }))
    return known!.it
  }
}

/** Files that somebody has been asked about, with the font: once is enough, also when a server starts again. */
const asked = session('asked', () => new Set<string>())

export function choices(options: BloddieOptions, host: () => Host) {
  const limits = { ...STILL, ...(typeof options.still === 'object' && options.still) }
  const css = { ...CSS, ...(typeof options.css === 'object' && options.css) }
  const reports: (() => string)[] = []
  const warned = new Set<string>()

  const during = busy((text) => host().say(text))

  let shrinking: ReturnType<typeof shrinker> | undefined
  const images = () => (shrinking ??= shrinker(options.images ?? QUALITY, host()))
  /** What everything else starts from. */
  const slimmed = kept(async (file, source) => isRivFile(file) ? { source, sizes: { before: 0, after: 0 } } : during(`making the images in ${name(file)} smaller`, images().slim(source)).catch(() => ({ source, sizes: { before: 0, after: 0 } })))
  /** Starts with the images of a file, which other threads can do while this one is busy. */
  const ahead = (file: string) => void slimmed(file)
  const load = (file: string) => loader(file, images().shrink)
  let listed: FontFile[] | undefined
  const fonts = () => (listed ??= fontFiles(options.fonts, host().root))

  const converted = kept(async (file, original, moment: Moment | undefined, segment: readonly number[] | undefined, theme: string | undefined, machine: string | false | undefined) => {
    const { source, sizes } = await slimmed(file)
    const made = prepare(file, source, moment, { limits, segment, load: load(file), fonts: fonts(), ...(theme && { theme }), ...(machine !== undefined && { machine }), original, sizes, rough: images().rough })
    return during(segment ? `checking if CSS can play ${name(file)}` : `drawing the still of ${name(file)}`, made)
  })
  /** A .riv file says itself whether a state machine controls it, and the build knows. */
  const plain = (file: string, { 'state-machine': name, ...attributes }: Attributes): Attributes => (isRivFile(file) || name === undefined ? attributes : { 'state-machine': name, ...attributes })
  const get = (file: string, given: Attributes, attributes = plain(file, given)) => converted(file, options.still === false ? undefined : momentOf(attributes), refusal(attributes) ? undefined : segmentOf(attributes), attributes.theme, isRivFile(file) ? machineOf(given).machine : undefined)

  const joined = kept(async (file, _, sounds: boolean) => {
    const { source } = await slimmed(file)
    return file.endsWith('.json') ? whole(source, load(file), sounds) : { data: source, note: '', silent: false, problems: [] }
  })
  /** What the engine gets: the file with those next to it, and their sounds if somebody wants to hear them. */
  async function live(file: string, sounds: boolean) {
    const it = await joined(file, sounds)
    for (const problem of it.problems) warn(file, problem)
    return it
  }

  const forced = ({ render }: Attributes) => render === 'css'

  /** Why it is not CSS, without a look at the file. */
  function refusal(attributes: Attributes) {
    if (attributes.render && !forced(attributes)) return `you asked for ${attributes.render}`
    if (options.css === false && !forced(attributes)) return 'the option "css" is off'
    return needsEngine(attributes)
  }

  /** The same with the file, and `left` bytes for the page. Whoever asks for CSS decides what is too much. */
  function objection(given: Attributes, { elements: it, elementsProblem, sounds, extension, riv }: Prepared, left = css.page) {
    const attributes = plain(extension, given)
    const no = riv?.problem ?? refusal(attributes) ?? (sounds && wantsSound(attributes) ? SOUND : it ? undefined : elementsProblem)
    if (no || !it || forced(attributes)) return no
    if (isActed(attributes, it.settings.acts)) return ACTS
    if (!('priority' in attributes) && ends(attributes, it.settings)) return 'it plays only once, and some browsers would start it before it is visible'
    if (it.size > css.most) return `it would add ${kb(it.size)} to the page`
    if (it.size > left) return `the page already has ${kb(css.page - left)} of CSS animations`
    if (it.count > css.elements) return `it takes ${it.count} elements`
    if (it.area > css.area) return `its layers cover ${it.area.toFixed(0)} times its size`
  }

  const name = (file: string) => relative(host().root, file)

  /** Those that text needs, of all animations since the last report. */
  let letters: Letters[] = []
  const place = () => ({ fonts: options.fonts, root: host().root, call: host().call })

  /** Keeps what became of it for the report. `how`: what plays it if it is not CSS, which may only be known then, with `fonts`, which it may only be built with. */
  function tell(file: string, it: Prepared, no: string | undefined, how: string | (() => string) = `engine, ${it.report}`, fonts: FontUse[] = [], strict = false) {
    letters.push(...(no === undefined ? it.fonts : fonts).map((use) => ({ ...use, name: name(file), file, ...(strict && { strict }) })))
    const made = it.elements && `CSS, ${kb(it.before)} -> ${kb(it.elements.size)} in the page, ${it.elements.count} elements, no player${it.images}${textIn(it.fonts)}${it.slots ? FIXED : ''}${it.sounds ? SILENT : ''}`
    reports.push(() => `${name(file)}: ${no === undefined ? made : `${typeof how === 'string' ? how : how()}${it.riv?.problem ? '' : `; not CSS: ${no}`}`}`)
  }

  function warn(file: string, text: string) {
    const line = `${name(file)} ${text}`
    if (!warned.has(line)) host().warn(line)
    warned.add(line)
  }

  /** Files that nobody has been asked about yet. */
  const offers = new Map<string, Offer>()
  const mayAsk = !(typeof options.fonts === 'object' && options.fonts.ask === false)
  /** Offers to save the letters of system fonts in the animations that `report` was about. */
  async function save(...how: [terminal?: Terminal, seconds?: number]) {
    const all = [...offers.values()]
    offers.clear()
    for (const { path, fonts } of all) for (const font of fonts) asked.add(`${path}\n${font}`)
    await ask(all, async (path, source) => (await convert(source, { film: true, letters: true, load: load(path), paint: images().paint, fonts: fonts() })).lettered!, ...how)
  }
  let waiting = false
  /** The same, once the process has nothing else to do. */
  const saveAtEnd = () => {
    if (!waiting && offers.size) atEnd(save)
    waiting ||= !!offers.size
  }

  /** The lines that are new since the last time. `how`: when it can offer to save letters. */
  let told = new Set<string>()
  function report(how?: Saving) {
    const all = new Set(reports.map((line) => line()))
    // Who said no has seen it.
    letters = letters.filter(({ file, font, system }) => !system || !asked.has(`${file}\n${font}`))
    const editable = new Map(letters.flatMap(({ file, path, system }) => (path && system && mayAsk ? [file!] : [])).map((file) => [file, isEditable(file, host().root)]))
    if (how !== 'build' && canAsk()) {
      for (const { file, name, font, path, system } of letters) {
        if (!path || !system || !editable.get(file!)) continue
        const { fonts } = offers.get(file!) ?? offers.set(file!, { path: file!, name, fonts: [] }).get(file!)!
        if (!fonts.includes(font)) fonts.push(font)
      }
    } else if (how) how = 'build'
    const system = [true, false].map((some) => systemFonts(letters.filter(({ file }) => !!editable.get(file!) === some), place(), some ? how : undefined))
    for (const text of [...system, missingFonts(letters, place())]) if (text) all.add(text.replaceAll('\n', '\n  '))
    const fresh = [...all].filter((line) => !told.has(line))
    told = all
    reports.length = 0
    letters = []
    return fresh
  }

  const every = kept(async (file, _, colors: Colors) => {
    const { source } = await slimmed(file)
    return during(`compiling ${name(file)}`, compile(source, host().cache, { load: load(file), paint: images().paint }, fonts(), colors))
  })
  const compiled = (file: string, { slots, theme, machine }: Colors = {}) => every(file, { ...(slots && { slots }), ...(theme && { theme }), ...(machine !== undefined && { machine }) })

  /**
   * An import, with places for its colors. Its file does not wait for what scripts do, which is known much later or, in
   * the build of a server, not at all, and both sides have to name the same one. Without slots in it, it is as any other.
   */
  const open = (file: string, colors: Colors) => compiled(file, { ...colors, slots: true })
  /** Whether scripts can change colors in imports. */
  const isOpen = () => !app || hasSlots(app.build)

  /** What compiled imports ask for, and tags on the same page: all of them share one player, whichever chunk comes first. */
  const shared = new Map<string, { path: string; backend: Backend; colors: Colors; free: boolean }>()
  /** `free`: what the code of the app does to its colors is not known yet. */
  const share = (path: string, backend: Backend, colors: Colors = {}, free = false) => void shared.set(JSON.stringify([backend, path, colors, free]), { path, backend, colors, free })
  /** Code that is not among the modules of the browser: scripts in pages, and what makes pages on a server. */
  const loose = new Set<string>()
  let app: { backend: Backend; build: string } | undefined
  /** Decides which player that is, once all are known, with the code of the app. `full`: one that can play whatever comes next. */
  async function settle(code: string, full = false) {
    code = [code, ...loose].join('\n')
    const all = [...shared.values()]
    const films = await Promise.all(all.map(async ({ path, colors, free }) => (await (free ? open(path, colors) : compiled(path, colors))).film))
    const both = all.flatMap((it, i) => (films[i] ? [{ ...it, film: films[i] }] : []))
    const free = both.filter(({ free }) => free)
    for (const [i, { problem, warning }] of asksTooMuch(free.map(({ film }) => film), code).entries()) {
      const { path, backend } = free[i]!
      if (problem) throw new Error(`${name(path)} is imported as a compiled file, but ${problem}. Remove "render=${backend}" from the import to use the engine.`)
      if (warning) warn(path, warning)
    }
    // Without a word about colors, a player that cannot change them plays the same file.
    const plain = ({ film, free, colors }: (typeof both)[number]) => (free && !opens(code, colors) ? { ...film, facts: { ...film.facts, slots: 0 } } : film)
    const { backend, build, notes } = together(both.map(plain), both.map(({ backend }) => backend))
    notes.forEach((note, i) => note && warn(both[i]!.path, `can't use "canvas" and uses "raster" instead: ${note}`))
    return (app = { backend, build: full ? FULL[backend] : build })
  }

  /** For a page with a player of its own: forgets what the others share, until somebody calls the answer. */
  function aside() {
    const [all, known] = [[...shared], app]
    shared.clear()
    return () => {
      shared.clear()
      for (const [key, it] of all) shared.set(key, it)
      app = known
    }
  }

  /** The same for .riv files, whose programs have a player of their own: what scripts import, and tags on pages with those. */
  const rivs = new Map<string, RivImport>()
  let rivApp: string | undefined
  const shareRiv = (it: RivImport) => void rivs.set(JSON.stringify(it), it)
  /** Which player that is, once all are known. `full` as for `settle`. */
  async function settleRiv(full = false) {
    const all = [...rivs.values()]
    const made = await Promise.all(all.map(async ({ path, machine }) => (await compiled(path, { ...(machine !== undefined && { machine }) })).riv!))
    const some = all.flatMap((it, i) => (made[i]!.program ? [{ ...it, riv: made[i]! }] : []))
    const { build, notes } = rivPlayer(some.map(({ riv }) => riv), some.map(({ render }) => render))
    notes.forEach((note, i) => note && warn(some[i]!.path, `can't use "canvas" and uses "raster" instead: ${note}`))
    return (rivApp = full ? RIV_FULL : build)
  }

  /** How to get the fonts that a file lacks. */
  const lacking = (file: string, fonts: FontUse[] = []) => missingFonts(fonts.map((use) => ({ ...use, name: name(file) })), place())

  /** What plays imports that do not say it. */
  const auto = autos({ render: options.render ?? 'raster', name, get, open, letter: (path, fonts) => void letters.push(...fonts.map((use) => ({ ...use, name: name(path), file: path }))) })

  return { auto, aside, limits, lacking, rivs, shareRiv, settleRiv, rivApp: () => rivApp, share, shared, loose, settle, open, isOpen, save, saveAtEnd, app: () => app, page: css.page, render: options.render ?? 'raster', name, forced, ahead, get, live, compile: compiled, objection, tell, warn, report }
}
