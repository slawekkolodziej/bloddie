/** Puts animations into HTML and into modules. What a bundler does differently is in `Page`. */
import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { asksToCompile, plan, runtime, scriptNeeds } from './compiled.ts'
import { write, type Attributes, type Backend } from './elements.ts'
import { css, picture, type BuiltAnimation } from './markup.ts'
import { dataUri, kb, type Prepared } from './prepare.ts'
import { mention } from './scripts.ts'
import { moduleUrls } from '../../player/src/worker/modules.ts'
import { hurry, isRestful } from './early.ts'
import { attributesOf, isLocal, SRC, TAG } from './attributes.ts'
import type { Choices } from './choice.ts'

/** Adds a file to the output and tells its URL. */
export type Put = (name: string, data: Uint8Array | string) => string

export interface Page {
  /** The file of an animation, by what its tag says. */
  find(src: string): string | undefined
  /** Not there in a development server that has no output: then images are in the page and `src` stays. */
  put?: Put
  /** Without `put`, the URL of a file that is ours. */
  at?(path: string): string
  /** The code of all scripts of the page, without what is ours. */
  code(): Promise<string>
  /** The URL that a file of the player has got, for `priority`. */
  part?(name: string): string | undefined
  /** The page has the styles of the pictures already. */
  styled?: boolean
}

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
  for (const match of html.matchAll(TAG)) {
    const attributes = attributesOf(match[1]!)
    const path = isLocal(attributes.src) && page.find(attributes.src)
    if (path) yield { match, attributes, path, it: await choices.get(path, attributes) }
  }
}

/** Between the two times that a page is looked at, tags say what plays them. */
const COMPILED = /\sdata-compiled="(\w+)\/(\w+)"/
/** Whether something in a page needs any player, and whether it needs the live one. */
export const needsPlayer = (html: string) => /<bloddie-player(?![^>]*\sdata-css[\s>])/.test(html)
export const needsElement = (html: string) => /<bloddie-player(?![^>]*\sdata-(css[\s>]|compiled=))/.test(html)

/**
 * Decides what becomes of the animations in some pages, and marks their tags. There is one player for all that is not
 * CSS: usually these are the same page, unless one of them can turn into another without a new start.
 */
export async function mark(htmls: string[], page: Page, choices: Choices): Promise<string[]> {
  let known: string | undefined
  const code = async () => (known ??= await page.code())
  const all: (Tag & { no: string | undefined })[][] = []
  for (const html of htmls) {
    let left = choices.page
    const here: (typeof all)[number] = []
    for await (const tag of tags(html, page, choices)) {
      const { attributes, it } = tag
      let no = choices.objection(attributes, it, left)
      const name = no === undefined && !choices.forced(attributes) && mention(await code(), attributes)
      if (name) no = `a script mentions "${name}"`
      if (no === undefined) left -= it.elements!.size
      here.push({ ...tag, no })
    }
    all.push(here)
  }

  const rest = all.flat().filter(({ no }) => no !== undefined)
  const wanted = rest.some(({ attributes }) => choices.render !== 'engine' || asksToCompile(attributes))
  const strangers = htmls.some((html, i) => (html.match(/<bloddie-player\b/g)?.length ?? 0) > all[i]!.length)
  const needs = async () => (strangers ? 'the page has an animation whose file is not known' : scriptNeeds(await code(), rest.map(({ attributes }) => attributes)))
  const made = wanted ? await plan(rest.map(({ path, attributes }) => ({ name: choices.name(path), attributes, compile: () => choices.compile(path) })), { render: choices.render, needs: await needs() }) : undefined

  rest.forEach(({ path, it, attributes, no }, i) => {
    let how: string | undefined
    if (made?.backend === 'engine') {
      // Who asks for the engine knows why.
      if (attributes.render !== 'engine') how = `engine, ${it.report}; not compiled: ${made.reasons[i]}`
      if (asksToCompile(attributes)) choices.warn(path, `is not compiled: ${made.reasons[i]}`)
    } else if (made) {
      const { films, notes, backend } = made
      how = `compiled for ${backend}, ${it.report.replace(/^[^,]*/, (before) => `${before} -> ${kb(films[i]!.data.length)}`)}${notes[i] ? `; not for canvas: ${notes[i]}` : ''}`
      if (notes[i] && attributes.render === 'canvas') choices.warn(path, `is not for canvas, and gets the rasterizer: ${notes[i]}`)
    }
    if (choices.forced(attributes)) choices.warn(path, `needs a player and is not CSS: ${no}`)
    choices.tell(path, it, no, how)
  })
  const player = made && made.backend !== 'engine' ? ` data-compiled="${made.backend}/${made.build}"` : ''
  return htmls.map((html, i) => {
    for (const { match, path, it, no } of all[i]!.reverse()) {
      if (no === undefined) choices.tell(path, it, no)
      html = html.slice(0, match.index) + match[0].replace(/\s*>$/, `${no === undefined ? ' data-css' : player}>`) + html.slice(match.index + match[0].length)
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
      const { styles: all, html: inside } = write(placed(it, page.put), attributes)
      const fresh = all.filter((style) => !styles.has(style))
      fresh.forEach((style) => styles.add(style))
      tag = match[0].replace(SRC, '') + (fresh.length ? `<style>${fresh.join('')}</style>` : '') + inside
    } else {
      const [, backend, build] = COMPILED.exec(match[0]) ?? []
      const files = backend && runtime(backend as Backend, build!)
      const animation: BuiltAnimation = { src: attributes.src!, width: it.width, height: it.height }
      if (files) {
        const { data } = (await choices.compile(path)).film!
        animation.src = page.put?.(it.name + '.bin', data) ?? `data:application/octet-stream;base64,${Buffer.from(data).toString('base64')}`
        // It finds the other two by its own tag; see packages/tiny/src/page.ts.
        start = `<script type="module" src="${ours(files.page)}" data-bloddie data-worker-url="${ours(files.worker)}" data-wasm-url="${ours(files.wasm)}"></script>`
      } else if (page.put) animation.src = page.put(it.name + it.extension, it.data)
      if (it.still) {
        animation.stillFrame = it.still.frame
        // Behind the hints, a picture in a file of its own would come late.
        const most = Math.min(left, 'priority' in attributes ? choices.limits.inline * 4 : choices.limits.inline)
        const inline = !page.put || it.still.size <= most
        if (inline) left -= it.still.size
        animation.still = inline ? dataUri(it.still.svg) : page.put!(it.name + '.svg', it.still.svg)
      }
      if (page.part && 'priority' in attributes) {
        restful &&= isRestful(!!it.still, attributes)
        worker = files ? ours(files.worker) : page.part('worker.js')
        urgent.add(files ? ours(files.wasm) : page.part('engine.wasm')).add(animation.src)
        if (!files) for (const name of modulesOf(it)) modules.add(page.part(name))
      }
      tag = match[0].replace(COMPILED, '').replace(SRC, () => ` src="${animation.src}"`)
      if (!('width' in attributes || 'height' in attributes) && it.width) tag = tag.replace(/\s*>$/, ` width="${it.width}" height="${it.height}">`)
      tag += picture(animation, attributes)
    }
    result += html.slice(at, match.index) + tag
    at = match.index + match[0].length
  }
  result += html.slice(at)
  if (!needsPlayer(result)) return result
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

/** `import hero from './hero.json?bloddie'`: what the module exports. `src` is missing where there is nothing to put. */
export async function imported(path: string, query: string, choices: Choices, put?: Put) {
  const attributes: Attributes = Object.fromEntries(new URLSearchParams(query))
  // Who imports it may do anything with it, so CSS has to be asked for. How it plays is up to `markup()`.
  const wanted = choices.forced(attributes)
  const it = await choices.get(path, wanted ? { ...attributes, autoplay: '' } : { ...attributes, render: 'engine' })
  const all: BuiltAnimation = { src: '', width: it.width, height: it.height }
  if (it.elements) all.elements = placed(it, put)
  else {
    if (put) all.src = put(it.name + it.extension, it.data)
    if (it.still) {
      all.stillFrame = it.still.frame
      all.still = put && it.still.size > choices.limits.inline ? put(it.name + '.svg', it.still.svg) : dataUri(it.still.svg)
    }
  }
  const no = wanted ? (it.elements ? undefined : it.elementsProblem) : ASK
  if (wanted && no) choices.warn(path, `needs a player and is not CSS: ${no}`)
  if (asksToCompile(attributes)) choices.warn(path, 'is not compiled: only animations in HTML can be, an import gets the engine')
  choices.tell(path, it, no)
  return all
}
