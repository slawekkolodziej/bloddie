/** Puts animations into HTML and into modules. What a bundler does differently is in `Page`. */
import { partsOf, rendererMask } from '../../tiny/parts.ts'
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { attributesNeed, colorsOf, cssNeeds, FULL, plan, plays, RIV_FULL, rivPlayer, rivPlays, rivRuntime, runtime, scriptNeeds, stiffness, type Compiled } from './compiled.ts'
import type { Colors, Riv } from './convert.ts'
import { asksToCompile, ends, wantsSound, write, type Attributes, type Backend } from './elements.ts'
import { picture, type BuiltAnimation } from './markup.ts'
import { base, css } from './styles.ts'
import { dataUri, kb, soundSavings, type Prepared } from './prepare.ts'
import { actsOf } from './attributes.ts'
import { autoImport, compiledImport, machineOf, mention, placeOf, rivImport, type Auto, type Said } from './scripts.ts'
import type { Whole } from './beside.ts'
import { moduleUrls } from '../../player/src/worker/modules.ts'
import { hurry, isRestful } from './early.ts'
import { attributesOf, isLocal, isRivFile, SRC, TAG } from './attributes.ts'
import { writtenFor } from './auto.ts'
import { FIXED, SILENT, type Choices } from './choice.ts'
import { controlled, factsOf } from './sheets.ts'
import { SOUND } from './css.ts'
import { textIn, type FontUse } from './fonts.ts'

/** Adds a file to the output and tells its URL. */
export type Put = (name: string, data: Uint8Array | string) => string

type Known = (src: string) => boolean

export interface Page {
  /** The file of an animation, by what its tag says. */
  find(src: string): string | undefined
  /** Not there in a development server that has no output: then images are in the page and `src` stays. */
  put?: Put
  /** Development servers can serve large sounds even without a build output. */
  score?(data: Uint8Array): string
  /** Without `put`, the URL of a file that is ours. */
  at?(path: string): string
  /** What all scripts of the page say and bring. */
  said(): Promise<Said>
  /** Other pages can take its place without a new start, so what they import counts here, too. */
  whole?: boolean
  /** The URL that a file of the player has got, for `priority`. */
  part?(name: string): string | undefined
  /** The script that starts the player for compiled imports, if it is a file of its own. Else tags bring theirs. */
  app?: string
  /** The same for .riv files. */
  rivApp?: string
  /** The page has the styles of the pictures already. */
  styled?: boolean
  /** Where scripts import what they show: whether a server has written the tag with this URL for them. */
  known?: Known | undefined
}

/** In the file already. */
const THEME = /\stheme\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+)/

/** What all pictures of one page may add to it. */
const PICTURES = 12_000

/** The elements, with their larger images in files of their own. */
export function placed({ name, elements }: Prepared, put?: Put) {
  const { html, css, width, height, seconds, rests, settings, images } = elements!
  const urls = images.map(({ type, data }) => put?.(`${name}.${type}`, data) ?? `data:image/${type};base64,${data.toString('base64')}`)
  return { html: html.replace(/bloddie:(\d+)/g, (_, i) => urls[i]!), css, width, height, seconds, rests, settings }
}

interface Tag {
  match: RegExpExecArray
  attributes: Attributes
  path: string
  it: Prepared
}

/** The animations in a page whose files are there: where their tags are, and what they need. */
async function* tags(html: string, page: Page, choices: Choices): AsyncGenerator<Tag> {
  const all = [...html.matchAll(TAG)].flatMap((match) => {
    const attributes = attributesOf(match[1]!)
    const path = isLocal(attributes.src) && page.find(attributes.src)
    return path ? [{ match, attributes, path }] : []
  })
  all.forEach(({ path }) => choices.ahead(path))
  for (const tag of all) yield { ...tag, it: await choices.get(tag.path, tag.attributes) }
}

/** The picture for before the engine. It would not have the same font. */
const live = ({ still, fonts }: Prepared) => (fonts.length ? undefined : still)

/** By how much the player for compiled files is smaller than the one for .riv files, with the same parts. */
const SMALLER = 9_000
const programFor = (it: Prepared, { program, acts }: Riv) => `compiled for the .riv player${acts ? ' with its state machine' : ''}, ${it.report.replace(/^[^,]*/, (before) => `${before} -> ${kb(program!.data.length)}`)}${program?.score ? `${soundSavings(program.audio)}, sound ${kb(program.score.length)} separately` : it.sounds ? SILENT : ''}`

const compiledFor = (backend: Backend, it: Prepared, { film, fonts }: Compiled, open = !!film!.facts.slots) => `compiled for ${backend}, ${it.report.replace(/^[^,]*/, (before) => `${before} -> ${kb(film!.data.length)}`)}${textIn(fonts)}${open ? ', colors in slots can change' : it.slots ? FIXED : ''}${film?.score ? `${soundSavings(film.audio)}, sound ${kb(film.score.length)} separately` : it.sounds ? SILENT : ''}`

/** A fragment stays out of the picture request. Only the worker that plays sound asks for this file. */
export function filmUrl(name: string, { data, score }: NonNullable<Compiled['film']>, put?: Put, serve?: Page['score'], program = false) {
  const url = (suffix: string, bytes: Uint8Array) => put?.(name + suffix, bytes) ?? `data:application/octet-stream;base64,${Buffer.from(bytes).toString('base64')}`
  const picture = program ? put?.(`${name}.${RIVB}`, data) ?? `data:application/x-${RIVB};base64,${Buffer.from(data).toString('base64')}` : url('.bin', data)
  return picture + (score ? `#sound=${serve?.(score) ?? url('.score', score)}` : '')
}

/** A fragment tells the shared worker which modules the compiler used. */
export function linkedUrl(url: string, film: NonNullable<Compiled['film']>) {
  const mask = rendererMask(partsOf(film.facts)) | (film.facts.slots ? 128 : 0) | (film.facts.acted ? 512 : 0)
  return url.replace(/#sound=|$/, (end) => `#film=${mask}${end}`)
}

/** Unified wasm-split module mask for a compiled Rive program. */
export function rivMaskOf(riv: Riv) {
  return rendererMask(partsOf(riv.program!.facts)) | (1 << 28) | (riv.acts || riv.program!.facts.watermark ? 1 << 29 : 0)
}

/** A fragment tells the shared worker which modules a compiled Rive program needs. */
export function rivLinkedUrl(url: string, riv: Riv) {
  return url.replace(/#sound=|$/, (end) => `#riv=${rivMaskOf(riv)}${end}`)
}

/** Between the two times that a page is looked at, tags say what plays them, and whether that is to be heard. */
const COMPILED = /\sdata-compiled="(\w+)\/([\w-]+)(\/open)?(\/sound)?"/
const HEARD = 'data-heard'
/** The same for .riv files that their own player plays: the build of it, or `none` where nothing can. `near`: loaded when one of them comes near. */
const RIV = /\sdata-riv="([\w-]+)(\/near)?(\/sound)?"/
/** By which packages/rive knows them. */
export const RIVB = 'rivb'
/**
 * What the players in a page are, where those of `optimize()` may be any, also those that `markup()` has written on a server. Scripts tell more about `known` ones than their text.
 * A .riv file that the build does not know is for `bloddie/riv`.
 */
const players = (html: string, known?: Known) =>
  ((known ? html.replace(/(<script\b[^>]*>)[^]*?<\/script>/gi, '$1') : html).match(/<bloddie-player\b[^>]*/g) ?? []).map((tag) =>
    /\sdata-css(?![\w-])/.test(tag) ? 'css'
    : /\sdata-optimized\b/.test(tag) ? 'engine'
    : RIV.test(tag) || /\ssrc="?([^"\s]*\.rivb?|data:application\/x-rivb)\b/.test(tag) ? 'riv'
    : known?.(attributesOf(tag).src ?? '') ? 'known'
    : COMPILED.test(tag) || /\ssrc="?([^"\s]*\.bin|data:application\/octet-stream)\b/.test(tag) ? 'compiled' : 'engine')
/** Whether something in a page needs the unified player. */
export const needsElement = (html: string, known?: Known) => players(html, known).includes('engine') || html.includes('data-compiled="linked/') || html.includes('data-compiled="raster/') || html.includes('data-riv="linked')

/**
 * Decides what becomes of the animations in some pages, and marks their tags. There is one player for all that is not
 * CSS: usually these are the same page, unless one of them can turn into another without a new start.
 */
export async function mark(htmls: string[], page: Page, choices: Choices): Promise<string[]> {
  let known: Said | undefined
  const said = async () => (known ??= await page.said())
  /** Whether the page has imports that do not say what plays them, and nobody knows yet: its tags get the same. */
  const open = !!page.put && (await said()).auto.length > 0
  const all: (Tag & { no: string | undefined; steers?: boolean })[][] = []
  for (const html of htmls) {
    let left = choices.page
    const here: (typeof all)[number] = []
    for await (const tag of tags(html, page, choices)) {
      const { attributes, it } = tag
      if (it.riv?.warning) choices.warn(tag.path, it.riv.warning)
      let no = choices.objection(attributes, it, left)
      for (const script of no === undefined && !choices.forced(attributes) ? (await said()).scripts : []) {
        const found = mention(script, attributes)
        if (found) no ??= `a script mentions "${found.name}" (${placeOf(script, found.at, found.text)})`
      }
      if (no === undefined) left -= it.elements!.size
      here.push({ ...tag, no })
    }
    all.push(here)
  }

  await steer()
  /** Lets a script control CSS where that is all the page needs then. */
  async function steer() {
    const those = all.flat().filter(({ no }) => no !== undefined)
    if (!those.length || open || htmls.some((html, i) => players(html).filter((it) => it !== 'css').length > all[i]!.length)) return
    const { element, engine, compiled, auto, rivs, others, settled, scripts } = await said()
    if (element || engine.length || compiled.length || auto.length || rivs.length || others || settled?.length) return
    if (scriptNeeds({ scripts, engine }, those.map(({ attributes }) => attributes))) return
    const why = new Map<Tag, string | undefined>()
    for (const here of all) {
      let left = choices.page
      for (const tag of here) {
        if (tag.it.sounds && colorsOf({ scripts }, tag.attributes).about.some(({ code }) => /\bsound\b/.test(code))) why.set(tag, SOUND)
        else if (tag.no !== undefined) why.set(tag, attributesNeed(tag.attributes) ?? choices.objection(tag.attributes, tag.it, left, true) ?? (tag.attributes.segment ? 'a script controls it, and it has a segment' : undefined) ?? cssNeeds(colorsOf({ scripts }, tag.attributes).about, tag.it.elements!, tag.attributes.theme))
        if (why.get(tag) === undefined) left -= tag.it.elements!.size
      }
    }
    // What stands in the way of the control says more than what stands in the way of CSS alone.
    for (const tag of those) if (why.get(tag) !== undefined && !choices.forced(tag.attributes)) tag.no = why.get(tag)
    if (![...why.values()].some((it) => it !== undefined)) for (const tag of those) Object.assign(tag, { no: undefined, steers: true })
  }

  const some = all.flat().filter(({ no }) => no !== undefined)
  const mine = page.known ?? (some.length || players(htmls.join('')).includes('engine') ? writtenFor(await said(), !!page.put) : undefined)
  const strangers = htmls.some((html, i) => players(html, mine).filter((it) => it === 'engine').length > all[i]!.length)
  const heard = async (attributes: Attributes) => wantsSound(attributes) || colorsOf(await said(), attributes).about.some(({ code }) => /\bsound\b/.test(code))
  /** What plays some of them together. Scripts can only be known where something is compiled. */
  async function choose(rest: Tag[]) {
    const imports = rest.length || strangers ? (await said()).compiled : []
    const colors: Colors[] = []
    const wanted = imports.length || rest.some(({ attributes }) => choices.render !== 'engine' || asksToCompile(attributes))
    const scripts = (await said()).scripts
    const compiled = async (path: string, attributes: Attributes, sounds: boolean, i: number): Promise<Compiled> => {
      const it = colorsOf(await said(), attributes)
      const options = { ...it.colors, ...(!isRivFile(path) && actsOf(attributes)), ...(sounds && (await heard(attributes)) && { sound: true }) }
      colors[i] = options
      const live = scriptNeeds({ scripts, engine: [] }, [attributes], true)
      if (live) return { problem: live }
      const { film, ...made } = await choices.compile(path, options)
      const problem = !film ? made.problem : film.unacted ?? stiffness(film, it.about)
      return problem ? { ...made, problem } : { ...made, film: film!, problem: undefined }
    }
    const made = wanted ? await plan(rest.map(({ path, attributes, it }, i) => ({ attributes, compile: () => compiled(path, attributes, it.sounds, i) })), choices.render) : undefined
    return { imports, colors, made }
  }

  /**
   * Those with a state machine need a player of their own, and take the others with them. Without one, a .riv file is compiled as any other, which is less to
   * load, unless the page has a player that cannot take it.
   */
  async function sorted(all: (Tag & { no: string | undefined })[]) {
    const some = all.filter(({ path }) => isRivFile(path))
    if (!some.length) return { rest: all, rivs: [] }
    const others = all.filter(({ path }) => !isRivFile(path))
    const made = await Promise.all(some.map(async (tag) => ({ ...tag, film: undefined, ...(await choices.compile(tag.path, { ...machineOf(tag.attributes), sound: tag.it.sounds && await heard(tag.attributes) })) })))
    const each = made.map((tag) => ({ ...tag, riv: tag.riv ?? ({ acts: false, problem: tag.problem ?? 'it can\'t be read' } satisfies Riv) }))
    const ways = async (attributes: Attributes) => attributes['state-machine'] === undefined && !attributesNeed(attributes) && !scriptNeeds({ ...(await said()), engine: [] }, [attributes])
    const free = await Promise.all(each.map(async ({ film, attributes }) => !!film && (await ways(attributes))))
    const size = (it: (typeof each)[number], form: 'film' | 'program') => (form === 'film' ? it.film : it.riv.program)?.data.length ?? 0
    const sum = (form: 'film' | 'program') => each.reduce((sum, it) => sum + size(it, form), 0)
    // Imports that do not say what plays them may still get the engine, which knows no .riv files.
    const compiles = choices.render !== 'engine' && !open && !(await said()).engine.length && !others.some(({ attributes }) => attributes.render === 'engine')
    const alone = !others.length && !(await said()).compiled.length
    // With both players there anyway, the smaller file is the better one.
    const films = each.filter((it, i) => free[i] && compiles && (alone ? free.every(Boolean) && sum('film') <= sum('program') + SMALLER : size(it, 'film') <= size(it, 'program')))
    let rest = [...others, ...films]
    // In the order of the page.
    rest = all.filter((tag) => rest.some(({ match }) => match === tag.match))
    return { rest, rivs: each.filter((it) => !films.includes(it)) }
  }

  const { rest, rivs } = await sorted(some)
  const { imports, colors, made } = await choose(rest)
  const scripts = await said()
  const needsEngine = rest.some(({ attributes }) => attributes.render === 'engine') || strangers || !!scripts.engine.length || !!made?.compiled.some((it) => !it.film) ||
    !!scriptNeeds(scripts, rest.map(({ attributes }) => attributes)) || ((open || imports.length > 0) && choices.auto.linked)
  if (open && (rest.length || rivs.length || strangers)) choices.auto.play()
  if (needsEngine && (imports.length || open)) choices.auto.linked = true

  // Raster .riv programs share the unified player; only explicit render="canvas" uses a sheet player.
  const ready = rivs.filter(({ riv }) => riv.program)
  const own = ready.length ? rivPlayer(ready.map(({ riv }) => riv), ready.map(({ attributes }) => attributes.render ?? choices.render)) : undefined
  const rivLinked = !!own && !own.build.endsWith('-sheet')
  // Whichever script comes first starts it, so all of them have to bring the same.
  const shares = own && !rivLinked && ((page.whole && choices.rivs.size > 0) || (await said()).rivs.length > 0)
  const rivSound = ready.some(({ riv }) => riv.program?.score)
  if (shares) for (const { path, attributes } of ready) choices.shareRiv({ path, ...machineOf(attributes), ...(rivSound && { sound: true }), ...(attributes.render && { render: attributes.render }) })
  rivs.forEach(({ path, it, attributes, no, riv }) => {
    if (!riv.program) {
      choices.warn(path, `can't be played: ${riv.problem}`)
      return choices.tell(path, it, no, `can't be played: ${riv.problem}`)
    }
    const note = own!.notes[ready.findIndex((other) => other.riv === riv)]
    if (note && attributes.render === 'canvas') choices.warn(path, `can't use "canvas" and uses "raster" instead: ${note}`)
    if (choices.forced(attributes)) choices.warn(path, `can't become CSS: ${no}`)
    choices.tell(path, it, no, `${programFor(it, riv)}${note ? `; not for canvas: ${note}` : ''}`)
  })

  const together = page.whole && choices.shared.size > 0
  let player = made ? needsEngine ? 'linked/linked' : `${made.backend}/${made.build}` : undefined
  if (player && !needsEngine && (open || imports.length || together)) {
    rest.forEach(({ path, attributes }, i) => choices.share(path, asksToCompile(attributes) ? (attributes.render as Backend) : (choices.render as Backend), colors[i]))
    // A development server knows no last import.
    player = open ? 'auto/auto' : page.put ? 'app/app' : `${made!.backend}/${FULL[made!.backend as Backend]}${made!.build.endsWith('-acts') ? '-acts' : ''}`
  }

  const loud = await Promise.all(rest.map(async ({ attributes, it }, i) => !made?.compiled[i]?.film && it.sounds && (await heard(attributes))))
  // A development server has them where they are.
  const live = await Promise.all(rest.map(({ path }, i) => (made?.compiled[i]?.film || !page.put ? undefined : choices.live(path, loud[i]!))))

  rest.forEach(({ path, it, attributes, no }, i) => {
    let how: string | (() => string) | undefined
    const fonts = made?.compiled[i]?.fonts
    if (made && !made.compiled[i]?.film) {
      // Who asks for the engine knows why.
      if (attributes.render !== 'engine') how = `engine, ${it.report}; not compiled: ${made.compiled[i]!.problem}`
      if (asksToCompile(attributes)) choices.warn(path, `is not compiled: ${made.compiled[i]!.problem}`)
    } else if (made) {
      const { compiled, notes, backend } = made
      how = `${compiledFor(needsEngine ? 'raster' : backend, it, compiled[i]!)}${notes[i] ? `; not for canvas: ${notes[i]}` : ''}`
      if (notes[i] && attributes.render === 'canvas') choices.warn(path, `can't use "canvas" and uses "raster" instead: ${notes[i]}`)
    }
    if (live[i]?.note) how = ((how as string | undefined) ?? `engine, ${it.report}`).replace(it.report, () => it.report + live[i]!.note)
    if (choices.forced(attributes)) choices.warn(path, `can't become CSS: ${no}`)
    // The engine has none of those that were found.
    choices.tell(path, it, no, how, !made?.compiled[i]?.film ? fonts?.filter(({ path }) => !path) : fonts)
  })
  return htmls.map((html, i) => {
    // The element is there without theirs, and pages that turn into others would not hear of new ones.
    const near = !rivLinked && !shares && !page.whole && all[i]!.some((tag) => rest.includes(tag)) && !all[i]!.some(({ match, attributes }) => 'priority' in attributes && rivs.some((it) => it.match === match))
    for (const tag of all[i]!.reverse()) {
      const { match, path, it, no } = tag
      if (no === undefined) choices.tell(path, it, no, tag.steers ? () => choices.moved(it, controlled()) : undefined)
      const at = rest.indexOf(tag as (typeof rest)[number])
      const riv = rivs.find((it) => it.match === tag.match)?.riv
      const mark = no === undefined ? ` data-css${tag.steers ? `="${factsOf(it.elements!)}"` : ''}` : riv ? ` data-riv="${!riv.program ? 'none' : rivLinked ? 'linked' : !page.put ? RIV_FULL : shares ? 'app' : own!.build}${riv.program && near ? '/near' : ''}${riv.program && !rivLinked && rivSound ? '/sound' : ''}"${riv.program?.score ? ` ${HEARD}` : ''}` : player && made?.compiled[at]?.film ? ` data-compiled="${player}${colors[at]?.slots ? '/open' : ''}${colors.some((it) => it.sound) ? '/sound' : ''}"${colors[at]?.sound ? ` ${HEARD}` : ''}` : loud[at] ? ` ${HEARD}` : ''
      html = html.slice(0, match.index) + match[0].replace(/\s*>$/, `${mark}>`) + html.slice(match.index + match[0].length)
    }
    return html
  })
}

/** Unified wasm-split modules needed for a compiled Lottie or Rive renderer mask. */
export function filmModuleNames(mask: number): string[] {
  const names: string[] = []
  if (mask & ((1 << 21) | (1 << 28) | (1 << 29))) names.push('lines.wasm')
  if (mask & ((1 << 19) | (1 << 20) | (1 << 23) | 2 | 64 | (1 << 25) | (1 << 26))) names.push('drawings.wasm')
  if (mask & (64 | (1 << 25))) names.push('images.wasm')
  if (mask & (2 | (1 << 26))) names.push('fx.wasm')
  if (mask & ((1 << 28) | (1 << 29))) names.push('reel.wasm')
  if (mask & (1 << 29)) names.push('acts.wasm')
  if (mask & 256) names.push('zip.wasm', 'machine.wasm')
  return names
}

export function modulesOf(it: Prepared) {
  const names = Object.keys(moduleUrls).filter((_, i) => it.modules & (1 << i)).map((name) => name + '.wasm')
  // Hints only. The reader makes the final decision after parsing, including for archives.
  const json = it.extension === '.json' ? new TextDecoder().decode(it.data) : ''
  if (/"ty"\s*:\s*"st"/.test(json)) names.push('lines.wasm')
  if (/"ty"\s*:\s*"(gs|gf)"/.test(json) || (it.modules & (2 | 16))) names.push('drawings.wasm')
  return [...new Set(names)]
}

/** Writes elements and pictures into the tags of a page that `mark` has seen. */
export async function fill(html: string, page: Page, choices: Choices) {
  const styles = new Set<string>()
  const urgent = new Set<string | undefined>()
  const modules = new Set<string | undefined>()
  let restful = true
  let left = PICTURES
  let result = ''
  let at = 0
  let start = ''
  let worker: string | undefined
  let startRiv = ''
  let startCss = ''
  let rivUrgent: { worker: string; urls: Set<string | undefined>; restful: boolean } | undefined
  /** The picture for before the player. */
  function stillFor({ name, still }: Pick<Prepared, 'name' | 'still'>, attributes: Attributes) {
    if (!still) return {}
    // Behind the hints, a picture in a file of its own would come late.
    const most = Math.min(left, 'priority' in attributes ? choices.limits.inline * 4 : choices.limits.inline)
    const inline = !page.put || still.size <= most
    if (inline) left -= still.size
    return { stillFrame: still.frame, still: inline ? dataUri(still.svg) : page.put!(name + '.svg', still.svg) }
  }
  /** A tag with what an animation has become. */
  function written(tag: string, animation: BuiltAnimation, attributes: Attributes) {
    tag = tag.replace(SRC, () => ` src="${animation.src}"`)
    if (!('width' in attributes || 'height' in attributes) && animation.width) tag = tag.replace(/\s*>$/, ` width="${animation.width}" height="${animation.height}">`)
    return tag + picture(animation, attributes)
  }
  const ours = (path: string) => page.put?.(basename(path), readFileSync(path)) ?? page.at!(path)
  for await (const { match, attributes, path, it } of tags(html, page, choices)) {
    let tag: string
    if (it.elements && 'data-css' in attributes) {
      const elements = placed(it, page.put)
      const fresh = [base, elements.css].filter((style) => !styles.has(style))
      fresh.forEach((style) => styles.add(style))
      // What ends waits for the script, which starts it when somebody sees it.
      const waits = !!attributes['data-css'] && ends(attributes, elements.settings)
      tag = match[0].replace(SRC, '') + (fresh.length ? `<style>${fresh.join('')}</style>` : '') + write(elements, attributes).replace(waits ? '<div style="' : '', (start) => start + (waits ? '--p:paused;' : ''))
      if (attributes['data-css']) startCss = `<script type="module" src="${ours(runtime('').css)}" data-bloddie-css></script>`
    } else if (RIV.exec(match[0])?.[1] === 'none') tag = match[0].replace(RIV, '').replace(SRC, '')
    else if (RIV.test(match[0])) {
      const [, known, , sound] = RIV.exec(match[0])!
      const riv = (await choices.compile(path, { ...machineOf(attributes), sound: HEARD in attributes })).riv!
      const build = known === 'linked' ? 'linked' : known === 'app' ? (choices.rivApp() ?? (await choices.settleRiv())) : known!
      if (build === 'linked' || !build.endsWith('-sheet')) {
        const src = rivLinkedUrl(filmUrl(it.name, riv.program!, page.put, page.score, true), riv)
        const animation: BuiltAnimation = { src, width: it.width, height: it.height, ...stillFor(it, attributes) }
        if (page.part && 'priority' in attributes) {
          restful &&= isRestful(!!it.still, attributes)
          worker = page.part('worker.js')
          urgent.add(page.part('engine.wasm')).add(src)
          modules.add(page.part('reel.js'))
          for (const name of filmModuleNames(rivMaskOf(riv))) urgent.add(page.part(name))
        }
        tag = written(match[0].replace(RIV, '').replace(` ${HEARD}`, ''), animation, attributes)
      } else {
        const files = rivRuntime(build, !!sound || (known === 'app' && choices.rivSound()))
        if (!rivPlays(build, riv)) throw new Error(`${choices.name(path)} needs another .riv player than the imports in the scripts of this page. Import this file in one of these scripts too, with "?bloddie".`)
        const src = filmUrl(it.name, riv.program!, page.put, page.score, true)
        const urls = `data-worker-url="${ours(files.worker)}" data-wasm-url="${[files.wasm, ...files.helpers].map(ours).join('#')}"`
        startRiv = known === 'app' && page.rivApp ? `<script type="module" src="${page.rivApp}"></script>` : `<script type="module" src="${ours(files.page)}" data-bloddie-riv ${urls}></script>`
        const animation: BuiltAnimation = { src, width: it.width, height: it.height, ...stillFor(it, attributes) }
        if (page.part && 'priority' in attributes) {
          const restful = isRestful(!!it.still, attributes)
          rivUrgent = { worker: ours(files.worker), urls: (rivUrgent?.urls ?? new Set()).add(ours(files.wasm)).add(src), restful: (rivUrgent?.restful ?? true) && restful }
        }
        tag = written(match[0].replace(RIV, '').replace(` ${HEARD}`, ''), animation, attributes)
      }
    } else {
      const [, kind, build, open, sound] = COMPILED.exec(match[0]) ?? []
      // By now it is known.
      const backend = kind === 'auto' && choices.auto.linked ? 'linked' : kind
      const app = backend === 'app' || backend === 'auto' ? choices.app()! : undefined
      const files = backend && backend !== 'linked' && backend !== 'raster' && app?.backend !== 'raster' && runtime(app?.build ?? build!, !!sound || !!app?.sound)
      const animation: BuiltAnimation = { src: attributes.src!, width: it.width, height: it.height }
      let compiledFilm: NonNullable<Compiled['film']> | undefined
      if (backend) {
        const colors = { slots: !!open, sound: HEARD in attributes, ...(attributes.theme && { theme: attributes.theme }) }
        const film = (compiledFilm = (await choices.compile(path, { ...colors, ...(!isRivFile(path) && actsOf(attributes)) })).film!)
        if (app && !plays(app.build, film)) throw new Error(`The player of this page can't play ${choices.name(path)}. The build chose it for the animations that scripts import. Also import this file in a script, with "?bloddie&render=${app.backend}${film.facts.slots ? '&slots' : ''}".`)
        animation.src = filmUrl(it.name, film, page.put, page.score)
        if (!files) animation.src = linkedUrl(animation.src, film)
      } else if (page.put) animation.src = page.put(it.name + it.extension, (await choices.live(path, HEARD in attributes)).data)
      if (files) {
        // It finds the other two by its own tag; see packages/tiny/src/page.ts.
        start = backend === 'auto' ? '' : app && page.app ? `<script type="module" src="${page.app}"></script>` : `<script type="module" src="${ours(files.page)}" data-bloddie data-worker-url="${ours(files.worker)}" data-wasm-url="${[files.wasm, ...files.helpers].map(ours).join('#')}"></script>`
      }
      const still = backend ? it.still : live(it)
      Object.assign(animation, stillFor({ ...it, still }, attributes))
      if (page.part && 'priority' in attributes) {
        restful &&= isRestful(!!still, attributes)
        worker = files ? ours(files.worker) : page.part('worker.js')
        urgent.add(files ? ours(files.wasm) : page.part('engine.wasm')).add(animation.src)
        if (backend && !files && compiledFilm) {
          for (const name of filmModuleNames(rendererMask(partsOf(compiledFilm.facts)) | (compiledFilm.facts.acted ? 256 : 0))) urgent.add(page.part(name))
        }
        if (!backend) urgent.add(page.part('original.wasm'))
        if (!backend) for (const name of modulesOf(it)) modules.add(page.part(name))
      }
      tag = written((backend && !open ? match[0].replace(THEME, '') : match[0]).replace(COMPILED, '').replace(` ${HEARD}`, ''), animation, attributes)
    }
    result += html.slice(at, match.index) + tag
    at = match.index + match[0].length
  }
  result += html.slice(at)
  if (players(result).every((it) => it === 'css')) return startCss ? intoHead(result, startCss) : result
  // Before any stylesheet, which scripts wait for.
  const script = (urgent.size ? `<script>${hurry(urgent, modules, worker, restful)}</script>` : '') + (rivUrgent ? `<script>${hurry(rivUrgent.urls, new Set(), rivUrgent.worker, rivUrgent.restful, 'bloddieEarlyRiv')}</script>` : '')
  return intoHead(result, script + (page.styled ? '' : `<style>${css}</style>`) + startRiv + start)
}

/** Early, so that every style of the page wins, but the charset has to be within the first kilobyte. */
export function intoHead(html: string, what: string) {
  const place = [/<meta\s+charset[^>]*>/i, /<head[^>]*>/i, /<html[^>]*>/i, /<!doctype[^>]*>/i, /^/].find((place) => place.test(html))!
  return html.replace(place, (before) => before + what)
}

/** Why an import without a wish is not CSS. */
export const ASK = 'add "&render=css" to the import for CSS'
/** Whether that is all that is known by now. */
export const isOpen = (no: Parameters<Choices['tell']>[2]) => no === ASK || typeof no === 'function'

/** The same where that would not help. */
const ACTS_RIV = 'a state machine controls it'

/** What the report says about an import whose sounds are files of their own. */
const ASK_SOUND = ', without the sound files next to it (add "&sound" to the import)'

/** Why an import is not CSS, or nothing if it is. */
export const noCss = (choices: Choices, path: string) => (choices.auto.styled() ? undefined : (choices.auto.noCss(path) ?? ASK))

/** What scripts get of the imports that only CSS moves: with the file that each stands for, for `know` in packages/tiny/src/sheet.ts. */
export const styledFor = (choices: Choices, put: Put) =>
  Promise.all((choices.auto.styled() ?? []).map(async ({ path, it }) => {
    const { html, css } = placed(it, put)
    // A strict policy lets scripts write styles, but not what they write into the page.
    return { src: put(it.name + it.extension, (await choices.live(path, false)).data), html: html.replaceAll(' style="', ' data-style="'), css, facts: factsOf(it.elements!) }
  }))

/** What the report says about an import that the engine plays, or whatever the build has chosen. */
export function played(choices: Choices, it: Prepared, live: Whole, auto?: Pick<Auto, 'path' | 'colors'>) {
  const styled = auto && choices.auto.styled()?.find(({ path }) => path === auto.path)
  if (styled) return choices.moved(styled.it, controlled())
  const { made, note = '' } = auto ? choices.auto.of(auto.path, auto.colors) : {}
  return made ? compiledFor(choices.app()?.backend ?? 'raster', it, made, !!made.film!.facts.slots && choices.isOpen()) : `engine, ${it.report}${live.note}${live.silent ? ASK_SOUND : ''}${note}`
}

/**
 * `import hero from './hero.json?bloddie'`: what the module exports. `src` is missing where there is nothing to put.
 * With `backend` the module also has to start the player for compiled files; `engine` takes that of the engine instead. `auto`: the
 * build decides later which of them it is, see auto.ts, and this module is the same for both.
 */
export async function imported(path: string, query: string, choices: Choices, put?: Put, engine = false, serve?: Page['score']) {
  const attributes: Attributes = Object.fromEntries(new URLSearchParams(query))
  // Who imports it may do anything with it, so CSS has to be asked for. How it plays is up to `markup()`.
  const wanted = choices.forced(attributes)
  const it = await choices.get(path, wanted ? { ...attributes, autoplay: '' } : { ...attributes, render: 'engine' })
  // Without a player, visitors would only ever see its first picture.
  if (wanted && !it.elements) throw new Error(`${choices.name(path)} can't become CSS: ${it.elementsProblem}.${it.riv?.problem ? '' : ' Remove "render=css" from its import, and the build chooses what plays it.'}`)
  const all: BuiltAnimation = { src: '', width: it.width, height: it.height }
  let backend: Backend | undefined
  let how: (() => string) | undefined
  let fonts: FontUse[] | undefined
  const auto = !choices.auto.free || engine ? undefined : autoImport(`${path}?${query}`)
  if (asksToCompile(attributes) && !isRivFile(path)) {
    const { colors } = compiledImport(`${path}?${query}`)!
    const made = await choices.open(path, colors)
    const { film, problem } = made
    // The page would need the engine for this one, and may have the other player for the next.
    if (!film || film.unacted) {
      const advice = choices.lacking(path, made.fonts)
      throw new Error(`${choices.name(path)} can't be compiled: ${film?.unacted ?? problem}. Remove "render=${attributes.render}" from its import to use the engine.${advice ? `\n${advice}` : ''}`)
    }
    if (!engine) {
      backend = attributes.render as Backend
      choices.share(path, backend, colors, true)
      how = () => compiledFor(backend!, it, made, !!film.facts.slots && choices.isOpen())
      fonts = made.fonts
      all.src = filmUrl(it.name, film, put, serve)
      // Inline tapes and unified raster players carry their module mask in the fragment.
      if (!put || backend !== 'canvas' || choices.auto.linked) all.src = linkedUrl(all.src, film)
      if (film.score) all.sound = true
    }
  }
  const riv = rivImport(`${path}?${query}`)
  let rivCanvas = false
  if (riv) {
    const { program, ...made } = (await choices.compile(path, { ...machineOf(attributes), sound: !!riv.sound })).riv ?? { acts: false, problem: it.riv?.problem }
    if (made.warning) choices.warn(path, made.warning)
    if (!program) throw new Error(`${choices.name(path)} can't be played: ${made.problem}.`)
    const picked = rivPlayer([{ ...made, program }], [attributes.render])
    rivCanvas = picked.build.endsWith('-sheet')
    if (rivCanvas) choices.shareRiv(riv)
    how = () => programFor(it, { ...made, program })
    all.src = filmUrl(it.name, program, put, serve, true)
    if (!rivCanvas) all.src = rivLinkedUrl(all.src, { ...made, program })
    if (program.score) all.sound = true
  }
  if (it.elements) {
    const elements = placed(it, put)
    all.elements = { ...elements, css: base + elements.css }
  } else {
    if (!riv && !asksToCompile(attributes)) {
      const { machine } = actsOf(attributes)
      const live = await choices.live(path, wantsSound(attributes), machine)
      all.src = put?.(it.name + it.extension, live.data) ?? (machine === undefined ? '' : `data:application/octet-stream;base64,${live.data.toString('base64')}`)
      if (it.sounds && !live.silent) all.sound = true
      how = () => played(choices, it, live, auto)
    } else if (!riv && put && !backend) all.src = put(it.name + it.extension, it.data)
    // With a font of the project it is what a compiled file looks like, if that is what plays.
    const still = backend || riv || auto ? it.still : live(it)
    if (still) {
      all.stillFrame = still.frame
      all.still = put && still.size > choices.limits.inline ? put(it.name + '.svg', still.svg) : dataUri(still.svg)
    }
  }
  const no = wanted ? undefined : auto ? () => noCss(choices, path) : backend ? `you asked for ${backend}` : riv && it.riv?.acts ? ACTS_RIV : ASK
  choices.tell(path, it, no, how, fonts, !!backend)
  return { all, backend, auto: !!auto, riv: rivCanvas, rivLinked: !!riv && !rivCanvas }
}
