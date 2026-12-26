/** Puts animations into HTML and into modules. What a bundler does differently is in `Page`. */
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { appNeeds, colorsOf, FULL, OTHER, plan, plays, runtime, scriptNeeds, stiffness, type Compiled } from './compiled.ts'
import type { Colors } from './convert.ts'
import { ACTS, asksToCompile, isActed, wantsSound, write, type Attributes, type Backend } from './elements.ts'
import { picture, type BuiltAnimation } from './markup.ts'
import { base, css } from './styles.ts'
import { dataUri, kb, type Prepared } from './prepare.ts'
import { autoImport, compiledImport, conflict, mention, placeOf, type Auto, type Said } from './scripts.ts'
import type { Whole } from './beside.ts'
import { moduleUrls } from '../../player/src/worker/modules.ts'
import { hurry, isRestful } from './early.ts'
import { attributesOf, isLocal, SRC, TAG } from './attributes.ts'
import { SOUND, writtenFor } from './auto.ts'
import { FIXED, SILENT, type Choices } from './choice.ts'
import { textIn, type FontUse } from './fonts.ts'

/** Adds a file to the output and tells its URL. */
export type Put = (name: string, data: Uint8Array | string) => string

type Known = (src: string) => boolean

export interface Page {
  /** The file of an animation, by what its tag says. */
  find(src: string): string | undefined
  /** Not there in a development server that has no output: then images are in the page and `src` stays. */
  put?: Put
  /** Without `put`, the URL of a file that is ours. */
  at?(path: string): string
  /** What all scripts of the page say and bring. */
  said(): Promise<Said>
  /** Another page with compiled imports can take its place without a new start. */
  shares?: boolean
  /** The URL that a file of the player has got, for `priority`. */
  part?(name: string): string | undefined
  /** The script that starts the player for compiled imports, if it is a file of its own. Else tags bring theirs. */
  app?: string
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

const compiledFor = (backend: Backend, it: Prepared, { film, fonts }: Compiled, open = !!film!.facts.slots) => `compiled for ${backend}, ${it.report.replace(/^[^,]*/, (before) => `${before} -> ${kb(film!.data.length)}`)}${textIn(fonts)}${open ? ', colors in slots can change' : it.slots ? FIXED : ''}${it.sounds ? SILENT : ''}`

/** Between the two times that a page is looked at, tags say what plays them, and whether that is to be heard. */
const COMPILED = /\sdata-compiled="(\w+)\/([\w-]+)(\/open)?"/
const HEARD = 'data-heard'
/** What the players in a page are, also those that `markup()` has written on a server. Scripts tell more about `known` ones than their text. */
const players = (html: string, known?: Known) => ((known ? html.replace(/(<script\b[^>]*>)[^]*?<\/script>/gi, '$1') : html).match(/<bloddie-player\b[^>]*/g) ?? []).map((tag) => (/\sdata-css(?![\w-])/.test(tag) ? 'css' : known?.(attributesOf(tag).src ?? '') ? 'known' : COMPILED.test(tag) || /\ssrc="?([^"\s]*\.bin|data:application\/octet-stream)\b/.test(tag) ? 'compiled' : 'engine'))
/** Whether something in a page needs the live player. */
export const needsElement = (html: string, known?: Known) => players(html, known).includes('engine')

/**
 * Decides what becomes of the animations in some pages, and marks their tags. There is one player for all that is not
 * CSS: usually these are the same page, unless one of them can turn into another without a new start.
 */
export async function mark(htmls: string[], page: Page, choices: Choices): Promise<string[]> {
  let known: Said | undefined
  const said = async () => (known ??= await page.said())
  /** Whether the page has imports that do not say what plays them, and nobody knows yet: its tags get the same. */
  const open = !!page.put && (await said()).auto.length > 0
  const all: (Tag & { no: string | undefined })[][] = []
  for (const html of htmls) {
    let left = choices.page
    const here: (typeof all)[number] = []
    for await (const tag of tags(html, page, choices)) {
      const { attributes, it } = tag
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

  const rest = all.flat().filter(({ no }) => no !== undefined)
  const mine = page.known ?? (rest.length || players(htmls.join('')).includes('engine') ? writtenFor(await said(), !!page.put) : undefined)
  const strangers = htmls.some((html, i) => players(html, mine).filter((it) => it === 'engine').length > all[i]!.length)
  const imports = rest.length || strangers ? (await said()).compiled : []
  const problem = imports.length && conflict(await said())
  if (problem) throw new Error(problem)
  /** Scripts can only be known where something is compiled. */
  const colors: Colors[] = []
  const wanted = imports.length || rest.some(({ attributes }) => choices.render !== 'engine' || asksToCompile(attributes))
  const needs = async () => (strangers ? 'the page has an animation whose file is not known' : scriptNeeds(await said(), rest.map(({ attributes }) => attributes)))
  const heard = async (attributes: Attributes) => wantsSound(attributes) || colorsOf(await said(), attributes).about.some(({ code }) => /\bsound\b/.test(code))
  const compiled = async (path: string, attributes: Attributes, sounds: boolean): Promise<Compiled> => {
    const it = colorsOf(await said(), attributes)
    if (sounds && (await heard(attributes))) return { problem: SOUND }
    colors.push(it.colors)
    const { film, ...made } = await choices.compile(path, it.colors)
    const problem = !film ? made.problem : isActed(attributes, !!film.facts.acts) ? ACTS : stiffness(film, it.about)
    return problem ? { ...made, problem } : { ...made, film: film!, problem: undefined }
  }
  const made = wanted ? await plan(rest.map(({ path, attributes, it }) => ({ name: choices.name(path), attributes, compile: () => compiled(path, attributes, it.sounds) })), { render: choices.render, needs: await needs() }) : undefined
  if (imports.length && made?.backend === 'engine') {
    throw new Error(`${imports[0]!.who}, which brings the player for compiled files, but the animations in the HTML of that page need the engine, and a page can only have one of them: ${made.reasons[0] ?? (await needs())}. Leave "render=${imports[0]!.backend}" out.`)
  }

  if (open) {
    const why = made?.backend === 'engine' ? ((await needs()) ?? made.reasons.find((why) => why.includes(OTHER)) ?? `${choices.name(rest[0]!.path)}${OTHER}${made.reasons[0]}`) : strangers ? await needs() : appNeeds(await said())
    if (why) choices.auto.object(why)
  }

  let player = made && made.backend !== 'engine' ? `${made.backend}/${made.build}` : undefined
  if (player && made?.backend !== 'engine' && (open || imports.length || page.shares)) {
    rest.forEach(({ path, attributes }, i) => choices.share(path, asksToCompile(attributes) ? (attributes.render as Backend) : (choices.render as Backend), colors[i]))
    // A development server knows no last import.
    player = open ? 'auto/auto' : page.put ? 'app/app' : `${made!.backend}/${FULL[made!.backend as Backend]}`
  }

  const loud = await Promise.all(rest.map(async ({ attributes, it }) => !player && it.sounds && (await heard(attributes))))
  // A development server has them where they are.
  const live = await Promise.all(rest.map(({ path }, i) => (player || !page.put ? undefined : choices.live(path, loud[i]!))))

  rest.forEach(({ path, it, attributes, no }, i) => {
    let how: string | (() => string) | undefined
    const fonts = made?.compiled[i]?.fonts
    if (made?.backend === 'engine') {
      // Who asks for the engine knows why.
      if (attributes.render !== 'engine') how = `engine, ${it.report}; not compiled: ${made.reasons[i]}`
      if (asksToCompile(attributes)) choices.warn(path, `is not compiled: ${made.reasons[i]}`)
    } else if (made) {
      const { compiled, notes, backend } = made
      how = `${compiledFor(backend, it, compiled[i]!)}${notes[i] ? `; not for canvas: ${notes[i]}` : ''}`
      if (notes[i] && attributes.render === 'canvas') choices.warn(path, `is not for canvas, and gets the rasterizer: ${notes[i]}`)
    }
    if (open && player) {
      const made = how as string
      how = () => (choices.auto.why() ? `engine, ${it.report}; not compiled: ${choices.auto.why()}` : made)
    }
    if (live[i]?.note) how = ((how as string | undefined) ?? `engine, ${it.report}`).replace(it.report, () => it.report + live[i]!.note)
    if (choices.forced(attributes)) choices.warn(path, `needs a player and is not CSS: ${no}`)
    // The engine has none of those that were found.
    choices.tell(path, it, no, how, made?.backend === 'engine' ? fonts?.filter(({ path }) => !path) : fonts)
  })
  return htmls.map((html, i) => {
    for (const tag of all[i]!.reverse()) {
      const { match, path, it, no } = tag
      if (no === undefined) choices.tell(path, it, no)
      const at = rest.indexOf(tag as (typeof rest)[number])
      const mark = no === undefined ? ' data-css' : player ? ` data-compiled="${player}${colors[at]?.slots ? '/open' : ''}"` : loud[at] ? ` ${HEARD}` : ''
      html = html.slice(0, match.index) + match[0].replace(/\s*>$/, `${mark}>`) + html.slice(match.index + match[0].length)
    }
    return html
  })
}

export const modulesOf = (it: Prepared) => Object.keys(moduleUrls).filter((_, i) => it.modules & (1 << i)).map((name) => name + '.wasm')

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
  const ours = (path: string) => page.put?.(basename(path), readFileSync(path)) ?? page.at!(path)
  for await (const { match, attributes, path, it } of tags(html, page, choices)) {
    let tag: string
    if (it.elements && 'data-css' in attributes) {
      const elements = placed(it, page.put)
      const fresh = [base, elements.css].filter((style) => !styles.has(style))
      fresh.forEach((style) => styles.add(style))
      tag = match[0].replace(SRC, '') + (fresh.length ? `<style>${fresh.join('')}</style>` : '') + write(elements, attributes)
    } else {
      const [, kind, build, open] = COMPILED.exec(match[0]) ?? []
      // By now it is known.
      const backend = kind === 'auto' && choices.auto.why() ? undefined : kind
      const app = backend === 'app' || backend === 'auto' ? choices.app()! : undefined
      const files = backend && runtime(app?.build ?? build!)
      const animation: BuiltAnimation = { src: attributes.src!, width: it.width, height: it.height }
      if (files) {
        const film = (await choices.compile(path, { slots: !!open, ...(attributes.theme && { theme: attributes.theme }) })).film!
        const { data } = film
        if (app && !plays(app.build, film)) throw new Error(`${choices.name(path)} came too late: the player of the page was chosen before, for what its scripts import. Import it in one of them with "?bloddie&render=${app.backend}${film.facts.slots ? '&slots' : ''}", too.`)
        animation.src = page.put?.(it.name + '.bin', data) ?? `data:application/octet-stream;base64,${Buffer.from(data).toString('base64')}`
        // It finds the other two by its own tag; see packages/tiny/src/page.ts.
        start = backend === 'auto' ? '' : app && page.app ? `<script type="module" src="${page.app}"></script>` : `<script type="module" src="${ours(files.page)}" data-bloddie data-worker-url="${ours(files.worker)}" data-wasm-url="${ours(files.wasm)}"></script>`
      } else if (page.put) animation.src = page.put(it.name + it.extension, (await choices.live(path, HEARD in attributes)).data)
      const still = files ? it.still : live(it)
      if (still) {
        animation.stillFrame = still.frame
        // Behind the hints, a picture in a file of its own would come late.
        const most = Math.min(left, 'priority' in attributes ? choices.limits.inline * 4 : choices.limits.inline)
        const inline = !page.put || still.size <= most
        if (inline) left -= still.size
        animation.still = inline ? dataUri(still.svg) : page.put!(it.name + '.svg', still.svg)
      }
      if (page.part && 'priority' in attributes) {
        restful &&= isRestful(!!still, attributes)
        worker = files ? ours(files.worker) : page.part('worker.js')
        urgent.add(files ? ours(files.wasm) : page.part('engine.wasm')).add(animation.src)
        if (!files) for (const name of modulesOf(it)) modules.add(page.part(name))
      }
      tag = (files && !open ? match[0].replace(THEME, '') : match[0]).replace(COMPILED, '').replace(` ${HEARD}`, '').replace(SRC, () => ` src="${animation.src}"`)
      if (!('width' in attributes || 'height' in attributes) && it.width) tag = tag.replace(/\s*>$/, ` width="${it.width}" height="${it.height}">`)
      tag += picture(animation, attributes)
    }
    result += html.slice(at, match.index) + tag
    at = match.index + match[0].length
  }
  result += html.slice(at)
  if (players(result).every((it) => it === 'css')) return result
  // Before any stylesheet, which scripts wait for.
  const script = urgent.size ? `<script>${hurry(urgent, modules, worker, restful)}</script>` : ''
  return intoHead(result, script + (page.styled ? '' : `<style>${css}</style>`) + start)
}

/** Early, so that every style of the page wins, but the charset has to be within the first kilobyte. */
export function intoHead(html: string, what: string) {
  const place = [/<meta\s+charset[^>]*>/i, /<head[^>]*>/i, /<html[^>]*>/i, /^/].find((place) => place.test(html))!
  return html.replace(place, (before) => before + what)
}

/** Why an import without a wish is not CSS. */
export const ASK = 'an import has to ask for it with "&render=css"'

/** What the report says about an import whose sounds are files of their own. */
const ASK_SOUND = ', without the sounds next to it, which take "&sound" in the import'

/** What the report says about an import that the engine plays, or whatever the build has chosen. */
export function played(choices: Choices, it: Prepared, live: Whole, auto?: Pick<Auto, 'path' | 'colors'>) {
  const { made, note = '' } = auto ? choices.auto.of(auto.path, auto.colors) : {}
  return made ? compiledFor(choices.app()!.backend, it, made, !!made.film!.facts.slots && choices.isOpen()) : `engine, ${it.report}${live.note}${live.silent ? ASK_SOUND : ''}${note}`
}

/**
 * `import hero from './hero.json?bloddie'`: what the module exports. `src` is missing where there is nothing to put.
 * With `backend` the module also has to start the player for compiled files; `engine` takes that of the engine instead. `auto`: the
 * build decides later which of them it is, see auto.ts, and this module is the same for both.
 */
export async function imported(path: string, query: string, choices: Choices, put?: Put, engine = false) {
  const attributes: Attributes = Object.fromEntries(new URLSearchParams(query))
  // Who imports it may do anything with it, so CSS has to be asked for. How it plays is up to `markup()`.
  const wanted = choices.forced(attributes)
  const it = await choices.get(path, wanted ? { ...attributes, autoplay: '' } : { ...attributes, render: 'engine' })
  // Without a player, visitors would only ever see its first picture.
  if (wanted && !it.elements) throw new Error(`${choices.name(path)} cannot be CSS, which its import asks for with "render=css": ${it.elementsProblem}. Leave that out, and the build chooses what plays it.`)
  const all: BuiltAnimation = { src: '', width: it.width, height: it.height }
  let backend: Backend | undefined
  let how: (() => string) | undefined
  let fonts: FontUse[] | undefined
  const auto = !choices.auto.free || engine ? undefined : autoImport(`${path}?${query}`)
  if (asksToCompile(attributes)) {
    const { colors } = compiledImport(`${path}?${query}`)!
    const made = await choices.open(path, colors)
    const { film, problem } = made
    // The page would need the engine for this one, and may have the other player for the next.
    if (!film) {
      const advice = choices.lacking(path, made.fonts)
      throw new Error(`${choices.name(path)} cannot be compiled, which its import asks for with "render=${attributes.render}": ${problem}. Leave that out, and the engine plays it.${advice ? `\n${advice}` : ''}`)
    }
    if (!engine) {
      backend = attributes.render as Backend
      choices.share(path, backend, colors, true)
      how = () => compiledFor(backend!, it, made, !!film.facts.slots && choices.isOpen())
      fonts = made.fonts
      all.src = put?.(it.name + '.bin', film.data) ?? `data:application/octet-stream;base64,${Buffer.from(film.data).toString('base64')}`
    }
  }
  if (it.elements) {
    const elements = placed(it, put)
    all.elements = { ...elements, css: base + elements.css }
  } else {
    if (!asksToCompile(attributes)) {
      const live = await choices.live(path, wantsSound(attributes))
      all.src = put?.(it.name + it.extension, live.data) ?? ''
      if (it.sounds && !live.silent) all.sound = true
      how = () => played(choices, it, live, auto)
    } else if (put && !backend) all.src = put(it.name + it.extension, it.data)
    // With a font of the project it is what a compiled file looks like, if that is what plays.
    const still = backend || auto ? it.still : live(it)
    if (still) {
      all.stillFrame = still.frame
      all.still = put && still.size > choices.limits.inline ? put(it.name + '.svg', still.svg) : dataUri(still.svg)
    }
  }
  const no = wanted ? undefined : backend ? 'as asked' : ASK
  choices.tell(path, it, no, how, fonts, !!backend)
  return { all, backend, auto: !!auto }
}
