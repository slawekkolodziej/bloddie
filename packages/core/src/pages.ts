/** Puts animations into HTML and into modules. What a bundler does differently is in `Page`. */
import { write, type Attributes } from '../../vite/src/elements.ts'
import { css, picture, type BuiltAnimation } from '../../vite/src/markup.ts'
import { dataUri, type Prepared } from '../../vite/src/prepare.ts'
import { mention } from '../../vite/src/scripts.ts'
import { moduleUrls } from '../../player/src/worker/modules.ts'
import { attributesOf, isLocal, needsPlayer, SRC, TAG } from './attributes.ts'
import type { Choices } from './choice.ts'

/** Adds a file to the output and tells its URL. */
export type Put = (name: string, data: Uint8Array | string) => string

export interface Page {
  /** The file of an animation, by what its tag says. */
  find(src: string): string | undefined
  /** Not there in a development server that has no output: then images are in the page and `src` stays. */
  put?: Put
  /** The code of all scripts of the page. */
  code(): Promise<string>
  /** The URL that a file of the player has got, for `priority`. */
  part?(name: string): string | undefined
}

/** What all pictures of one page may add to it. */
const PICTURES = 12_000

/** The elements, with their larger images in files of their own. */
export function placed({ name, elements }: Prepared, put?: Put) {
  const { html, css, width, height, seconds, rests, settings, images } = elements!
  const urls = images.map(({ type, data }) => put?.(`${name}.${type}`, data) ?? `data:image/${type};base64,${data.toString('base64')}`)
  return { html: html.replace(/bloddie:(\d+)/g, (_, i) => urls[i]!), css, width, height, seconds, rests, settings }
}

/** The animations in a page whose files are there: where their tags are, and what they need. */
async function* tags(html: string, page: Page, choices: Choices) {
  for (const match of html.matchAll(TAG)) {
    const attributes = attributesOf(match[1]!)
    const path = isLocal(attributes.src) && page.find(attributes.src)
    if (path) yield { match, attributes, path, it: await choices.get(path, attributes) }
  }
}

/** Marks what becomes CSS with `data-css`. The rest needs the player. */
export async function mark(html: string, page: Page, choices: Choices) {
  let code: string | undefined
  let left = choices.page
  let result = ''
  let at = 0
  for await (const { match, attributes, path, it } of tags(html, page, choices)) {
    if (!choices.decides(attributes)) continue
    let no = choices.objection(attributes, it, left)
    if (no === undefined && !choices.forced(attributes)) {
      code ??= await page.code()
      const name = mention(code, attributes)
      if (name) no = `a script mentions "${name}"`
    }
    choices.tell(path, it, no)
    if (no !== undefined) continue
    left -= it.elements!.size
    result += html.slice(at, match.index) + match[0].replace(/\s*>$/, ' data-css>')
    at = match.index + match[0].length
  }
  return result + html.slice(at)
}

const early = (urls: Set<string | undefined>) => JSON.stringify([...urls].filter(Boolean)).replace(/</g, '\\u003c')

/**
 * Starts the downloads of what is urgent. See `bloddieEarly` in the player's page.ts.
 * `restful`: there is nothing urgent for who wants less motion; see `rest` in element.ts.
 */
export function hurry(urgent: Set<string | undefined>, modules: Set<string | undefined>, worker: string | undefined, restful: boolean) {
  const first = worker ? `worker:fetch(${JSON.stringify(worker)}).then(r=>r.arrayBuffer())` : ''
  // The worker finds modules in the HTTP cache. Safari does not while they are still on their way, and would
  // download them again; it has no requestIdleCallback.
  const late = modules.size ? `;if(self.requestIdleCallback)for(let u of${early(modules)})fetch(u)` : ''
  const start = `bloddieEarly={${first}};for(let u of${early(urgent)})bloddieEarly[new URL(u,document.baseURI).href]=fetch(u)${late}`
  return restful ? `if(!matchMedia('(prefers-reduced-motion:reduce)').matches){${start}}` : start
}

export const isRestful = (it: Prepared, attributes: Attributes) => !!it.still && 'autoplay' in attributes && attributes['reduced-motion'] !== 'ignore'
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
  for await (const { match, attributes, it } of tags(html, page, choices)) {
    let tag: string
    if (it.elements && 'data-css' in attributes) {
      const { styles: all, html: inside } = write(placed(it, page.put), attributes)
      const fresh = all.filter((style) => !styles.has(style))
      fresh.forEach((style) => styles.add(style))
      tag = match[0].replace(SRC, '') + (fresh.length ? `<style>${fresh.join('')}</style>` : '') + inside
    } else {
      const animation: BuiltAnimation = { src: page.put?.(it.name + it.extension, it.data) ?? attributes.src!, width: it.width, height: it.height }
      if (it.still) {
        animation.stillFrame = it.still.frame
        // Behind the hints, a picture in a file of its own would come late.
        const most = Math.min(left, 'priority' in attributes ? choices.limits.inline * 4 : choices.limits.inline)
        const inline = !page.put || it.still.size <= most
        if (inline) left -= it.still.size
        animation.still = inline ? dataUri(it.still.svg) : page.put!(it.name + '.svg', it.still.svg)
      }
      if (page.part && 'priority' in attributes) {
        restful &&= isRestful(it, attributes)
        urgent.add(page.part('engine.wasm')).add(animation.src)
        for (const name of modulesOf(it)) modules.add(page.part(name))
      }
      tag = match[0].replace(SRC, () => ` src="${animation.src}"`)
      if (!('width' in attributes || 'height' in attributes) && it.width) tag = tag.replace(/\s*>$/, ` width="${it.width}" height="${it.height}">`)
      tag += picture(animation, attributes)
    }
    result += html.slice(at, match.index) + tag
    at = match.index + match[0].length
  }
  result += html.slice(at)
  if (!needsPlayer(result)) return result
  // Before any stylesheet, which scripts wait for.
  const script = urgent.size ? `<script>${hurry(urgent, modules, page.part?.('worker.js'), restful)}</script>` : ''
  return intoHead(result, `${script}<style>${css}</style>`)
}

/** Early, so that every style of the page wins, but the charset has to be within the first kilobyte. */
export function intoHead(html: string, what: string) {
  const place = [/<meta\s+charset[^>]*>/i, /<head[^>]*>/i, /<html[^>]*>/i, /^/].find((place) => place.test(html))!
  return html.replace(place, (before) => before + what)
}

/** `import hero from './hero.json?bloddie'`: what the module exports. `src` is missing where there is nothing to put. */
export async function imported(path: string, query: string, choices: Choices, put?: Put) {
  const attributes: Attributes = Object.fromEntries(new URLSearchParams(query))
  // Who imports it may do anything with it, so CSS has to be asked for. How it plays is up to `markup()`.
  const wanted = choices.forced(attributes)
  const it = await choices.get(path, wanted ? { ...attributes, autoplay: '' } : { ...attributes, render: 'engine' })
  const all: BuiltAnimation = { src: '', width: it.width, height: it.height }
  if (choices.decides(attributes)) choices.tell(path, it, wanted ? (it.elements ? undefined : it.elementsProblem) : 'an import has to ask for it with "&render=css"')
  if (it.elements) all.elements = placed(it, put)
  else {
    if (put) all.src = put(it.name + it.extension, it.data)
    if (it.still) {
      all.stillFrame = it.still.frame
      all.still = put && it.still.size > choices.limits.inline ? put(it.name + '.svg', it.still.svg) : dataUri(it.still.svg)
    }
  }
  return all
}
