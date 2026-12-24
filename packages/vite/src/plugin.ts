/**
 * The Vite plugin. In a build, `<bloddie-player src="./hero.json">` in HTML becomes elements that only CSS moves if the
 * animation allows it. All others, and `import hero from './hero.json?bloddie'`, get a compiled file and, where that
 * works, a picture of the first frame. In development all play the source.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin, ResolvedConfig, Rolldown } from 'vite'
import type { Moment } from './compile.ts'
import { moduleUrls } from '../../player/src/worker/modules.ts'
import { ends, needsEngine, segmentOf, write, type Attributes } from './elements.ts'
import { css, picture, type CompiledAnimation } from './markup.ts'
import { dataUri, kb, prepare, type Limits, type Prepared } from './prepare.ts'
import { codeOf, mention } from './scripts.ts'

export type { CompiledAnimation } from './markup.ts'

export interface BloddieOptions {
  /** `false` leaves out the pictures of first frames. */
  still?: boolean | Partial<Limits>
  /** When an animation becomes elements that only CSS moves, if it can: `false` is never, except with `render="css"`. */
  css?: boolean | Partial<CssLimits>
}

export interface CssLimits {
  /** Bytes of gzip that one animation may add to a page, and that all of them may. */
  most: number
  page: number
  /** How many elements it may take. */
  elements: number
  /** How much they may cover together, in times of the picture. */
  area: number
}

const DEFAULTS: Limits = { inline: 4096, most: 40_000 }
/** What all pictures of one page may add to it. */
const PAGE = 12_000
/**
 * The engine takes about 70 KB before the first animation moves, but none of them in the way of the page. So CSS has to
 * stay far below that. Each element costs a layer, in memory and with every frame, where the engine has one canvas.
 */
const CSS: CssLimits = { most: 10_240, page: 30_720, elements: 25, area: 8 }

const names = Object.keys(moduleUrls)
const runtime = fileURLToPath(new URL('../dist/runtime/', import.meta.url))
const QUERY = /\.(json|lottie)\?(.*&)?bloddie(&|$)/
/** One that needs the player. */
const PLAYER = /<bloddie-player(?![^>]*\sdata-css[\s>])/
const TAG = /<bloddie-player((?:\s+[^\s=>"']+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*>/g
const SRC = /\ssrc\s*=\s*("[^"]*"|'[^']*'|[^\s"'>]+)/
const ATTRIBUTE = /([^\s=>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g

function attributesOf(text: string) {
  const all: Attributes = {}
  for (const [, name, a, b, c] of text.matchAll(ATTRIBUTE)) all[name!] = (a ?? b ?? c ?? '').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
  return all
}

/** Which frame shows first, by the options of the player. */
function momentOf({ still, segment, loop, direction }: Attributes): Moment | undefined {
  if (still === 'none' || still === 'false') return
  const parts = segment?.split(/[\s,]+/).map(Number)
  const range = parts?.length === 2 && parts.every(Number.isFinite) ? ([parts[0]!, parts[1]!] as const) : undefined
  // Which frames a marker stands for is only known in the file.
  if (segment && !range && !still) return
  return {
    frame: still && Number.isFinite(+still) ? +still : 'first',
    loop: loop !== undefined && loop !== 'false',
    ...(range && { segment: range }),
    backwards: direction === '-1' || direction === 'reverse',
  }
}

export default function bloddie(options: BloddieOptions = {}): Plugin[] {
  const limits = { ...DEFAULTS, ...(typeof options.still === 'object' && options.still) }
  const cssLimits = { ...CSS, ...(typeof options.css === 'object' && options.css) }
  let config: ResolvedConfig
  let emit: Rolldown.PluginContext
  const done = new Map<string, Promise<Prepared>>()
  const reports = new Set<string>()

  function get(file: string, attributes: Attributes) {
    const moment = options.still === false ? undefined : momentOf(attributes)
    const segment = config.command === 'build' && !refusal(attributes) ? segmentOf(attributes) : undefined
    const key = file + JSON.stringify([moment, segment])
    if (!done.has(key)) done.set(key, prepare(file, moment, limits, segment))
    return done.get(key)!
  }

  const forced = ({ render }: Attributes) => render === 'css'

  /** Why it is for the engine, without a look at the file. */
  function refusal(attributes: Attributes) {
    if (attributes.render === 'engine') return 'as asked'
    if (options.css === false && !forced(attributes)) return 'the option is off'
    return needsEngine(attributes)
  }

  /** The same with the file. Whoever asks for CSS decides what is too much. */
  function objection(attributes: Attributes, { elements: it, elementsProblem }: Prepared, left: number) {
    const no = refusal(attributes) ?? (it ? undefined : elementsProblem)
    if (no || !it || forced(attributes)) return no
    if (!('priority' in attributes) && ends(attributes, it.settings)) return 'it ends, and not all browsers would wait for it to be seen'
    if (it.size > cssLimits.most) return `it would add ${kb(it.size)} to the page`
    if (it.size > left) return `the page has ${kb(cssLimits.page - left)} of CSS animations already`
    if (it.count > cssLimits.elements) return `it takes ${it.count} elements`
    if (it.area > cssLimits.area) return `its layers cover ${it.area.toFixed(0)} times the picture`
  }

  function tell(file: string, it: Prepared, no: string | undefined) {
    const css = it.elements && `CSS, ${kb(it.before)} -> ${kb(it.elements.size)} in the page, ${it.elements.count} elements, no player`
    reports.add(`${relative(config.root, file)}: ${no === undefined ? css : `engine, ${it.report}; not CSS: ${no}`}`)
  }

  const file = (name: string, source: Uint8Array | string) => emit.emitFile({ type: 'asset', name, source })

  /** The elements, with their images in files. `at` makes a URL of one. */
  function placed({ name, elements }: Prepared, at: (ref: string) => string) {
    const { html, css, width, height, seconds, rests, settings, images } = elements!
    const urls = images.map(({ type, data }) => at(file(`${name}.${type}`, data)))
    return { html: html.replace(/bloddie:(\d+)/g, (_, i) => urls[i]!), css, width, height, seconds, rests, settings }
  }

  /** The animations in a page whose files are there: where their tags are, and what they need. */
  async function* tags(html: string, page: string) {
    for (const match of html.matchAll(TAG)) {
      const attributes = attributesOf(match[1]!)
      const { src } = attributes
      if (!src || !/\.(json|lottie)$/.test(src) || /^\w+:|^\/\//.test(src)) continue
      const path = [src[0] === '/' ? join(config.root, src) : join(dirname(page), src), join(config.publicDir, src)].find((path) => existsSync(path))
      if (path) yield { match, attributes, path, it: await get(path, attributes) }
    }
  }

  const main: Plugin = {
    name: 'bloddie',
    enforce: 'pre',

    config: () => ({
      resolve: {
        // One player for the whole page, so that all animations share one worker and one engine.
        alias: [
          { find: /^bloddie$/, replacement: runtime + 'index.js' },
          { find: /^bloddie\/element$/, replacement: runtime + 'element.js' },
        ],
      },
      optimizeDeps: { exclude: ['bloddie', '@bloddie/vite'] },
    }),

    configResolved(resolved) {
      config = resolved
      const { assetsInlineLimit: usual } = resolved.build
      // Inlined, the rarely needed parts of the worker would always be downloaded, a third larger.
      resolved.build.assetsInlineLimit = (path, content) =>
        path.startsWith(runtime) ? false : typeof usual === 'function' ? usual(path, content) : content.length < usual
    },

    buildStart() {
      emit = this as unknown as Rolldown.PluginContext
      done.clear()
      reports.clear()
    },

    async resolveId(id, importer) {
      const own = /^\/@bloddie\/(client|element)$/.exec(id)
      if (own) return `${runtime}${own[1]}.js`
      if (!QUERY.test(id)) return
      const [path, query] = id.split('?')
      const found = await this.resolve(path!, importer, { skipSelf: true })
      return found && `${found.id}?${query}`
    },

    async load(id) {
      if (!QUERY.test(id)) return
      const [path, query] = id.split('?') as [string, string]
      this.addWatchFile(path)
      const attributes: Attributes = Object.fromEntries(new URLSearchParams(query))
      // Who imports it may do anything with it, so CSS has to be asked for. How it plays is up to `markup()`.
      const wanted = forced(attributes)
      const it = await get(path, wanted ? { ...attributes, autoplay: '' } : { ...attributes, render: 'engine' })
      const all: CompiledAnimation = { src: '', width: it.width, height: it.height }
      const build = config.command === 'build'
      let first = ''
      if (build) tell(path, it, wanted ? (it.elements ? undefined : it.elementsProblem) : 'an import has to ask for it with "&render=css"')
      if (build && it.elements) {
        all.elements = placed(it, (ref) => `__VITE_ASSET__${ref}__`)
        return { code: `export default ${JSON.stringify(all)}`, moduleType: 'js' as const }
      }
      if (build) all.src = `__VITE_ASSET__${file(it.name + it.extension, it.data)}__${it.hash}`
      else first = `import src from ${JSON.stringify(`${path}?url`)}\n`
      if (it.still) {
        all.stillFrame = it.still.frame
        const inline = !build || it.still.size <= limits.inline
        all.still = inline ? dataUri(it.still.svg) : `__VITE_ASSET__${file(it.name + '.svg', it.still.svg)}__`
      }
      if (it.still) first += `import ${JSON.stringify(runtime + '../still.css')}\n`
      return { code: `${first}export default { ...${JSON.stringify(all)}${build ? '' : ', src'} }`, moduleType: 'js' as const }
    },

    transformIndexHtml: {
      // After Vite: it would not find files that this has only just made.
      order: 'post',
      async handler(html, { filename, bundle }) {
        if (!/<bloddie-player\b/.test(html)) return
        const build = config.command === 'build'
        const url = (name: string) => (config.base === './' || !config.base ? relative(dirname(relative(config.root, filename)), name) || name : config.base + name)
        /** A file of the player, which Vite has given another name. */
        const part = (name: string) => {
          // Vite bundles the worker once more, so its content is not that of ours.
          if (name === 'worker.js') return Object.keys(bundle ?? {}).filter((name) => /\bworker-[\w-]+\.js$/.test(name)).map(url)[0]
          const source = readFileSync(runtime + name)
          const same = Object.values(bundle ?? {}).find((file) => file.type === 'asset' && source.equals(Buffer.from(file.source)))
          return same && url(same.fileName)
        }
        const styles = new Set<string>()
        const hints = new Set<string | undefined>()
        let compiled = true
        let urgent = false
        let left = PAGE
        let result = ''
        let at = 0
        for await (const { match, attributes, it } of tags(html, filename)) {
          const { src } = attributes
          if (it.elements && 'data-css' in attributes) {
            const { styles: all, html: inside } = write(placed(it, (ref) => url(emit.getFileName(ref))), attributes)
            const fresh = all.filter((style) => !styles.has(style))
            fresh.forEach((style) => styles.add(style))
            result += html.slice(at, match.index) + match[0].replace(SRC, '') + (fresh.length ? `<style>${fresh.join('')}</style>` : '') + inside
            at = match.index + match[0].length
            continue
          }
          const animation: CompiledAnimation = { src: src!, width: it.width, height: it.height }
          if (build) animation.src = url(emit.getFileName(file(it.name + it.extension, it.data))) + it.hash
          if (it.still) {
            animation.stillFrame = it.still.frame
            // Behind the hints, a picture in a file of its own would come late.
            const most = Math.min(left, 'priority' in attributes ? limits.inline * 4 : limits.inline)
            const inline = !build || it.still.size <= most
            if (inline) left -= it.still.size
            animation.still = inline ? dataUri(it.still.svg) : url(emit.getFileName(file(it.name + '.svg', it.still.svg)))
          }
          compiled &&= it.extension === '.blo'
          if (build && 'priority' in attributes) {
            urgent ||= !it.still
            hints.add(animation.src.replace(/#.*/, ''))
            const needs = Number(it.hash.slice(1))
            names.forEach((name, i) => needs & (1 << i) && hints.add(part(name + '.wasm')))
          }
          let tag = match[0].replace(SRC, () => ` src="${animation.src}"`)
          if (!('width' in attributes || 'height' in attributes) && it.width) tag = tag.replace(/\s*>$/, ` width="${it.width}" height="${it.height}">`)
          result += html.slice(at, match.index) + tag + picture(animation, attributes)
          at = match.index + match[0].length
        }
        // With other animations on the page, only the browser finds out which of the two cores it takes.
        if (hints.size && compiled && !PLAYER.test(html.slice(at))) hints.add(part('lean.wasm'))
        const urls = JSON.stringify([...hints].filter(Boolean)).replace(/</g, '\\u003c')
        // With a picture there already, what the rest of the page still needs comes first.
        const rank = urgent ? '' : ',{priority:"low"}'
        // Before any stylesheet, which scripts wait for. See `bloddieEarly` in the player's page.ts.
        // The worker's script can only come from the HTTP cache. Browsers ask for it last, and all else waits for it.
        const worker = part('worker.js')
        const first = worker ? `worker:fetch(${JSON.stringify(worker)}${rank}).then(r=>r.arrayBuffer())` : ''
        const early = hints.size ? `<script>bloddieEarly={${first}};for(let u of${urls})bloddieEarly[u=new URL(u,document.baseURI).href]=fetch(u${rank})</script>` : ''
        result += html.slice(at)
        if (!PLAYER.test(result)) return result
        const style = `${early}<style>${css}</style>`
        // Early, so that every style of the page wins, but the charset has to be within the first kilobyte.
        const place = [/<meta\s+charset[^>]*>/i, /<head[^>]*>/i, /<html[^>]*>/i, /^/].find((place) => place.test(result))!
        return result.replace(place, (before) => before + style)
      },
    },

    closeBundle() {
      if (!reports.size) return
      config.logger.info('\nLottie animations:')
      for (const report of reports) config.logger.info(`  ${report}`)
      reports.clear()
    },
  }

  /** Decides which animations become CSS, and starts the player for the others. Before Vite, which bundles it. */
  const loader: Plugin = {
    name: 'bloddie:loader',
    transformIndexHtml: {
      order: 'pre',
      async handler(html, { filename }) {
        if (!/<bloddie-player\b/.test(html)) return
        const build = config.command === 'build'
        let code: string | undefined
        let left = cssLimits.page
        let pictures = 0
        let result = ''
        let at = 0
        for await (const { match, attributes, path, it } of tags(html, filename)) {
          let no = build ? objection(attributes, it, left) : ''
          if (no === undefined && !forced(attributes)) {
            code ??= await codeOf(html, filename, config.publicDir, runtime, emit)
            const name = mention(code, attributes)
            if (name) no = `a script mentions "${name}"`
          }
          if (build) tell(path, it, no)
          if (no === undefined) {
            left -= it.elements!.size
            result += html.slice(at, match.index) + match[0].replace(/\s*>$/, ' data-css>')
            at = match.index + match[0].length
          } else if (it.still && !('priority' in attributes)) pictures++
        }
        result += html.slice(at)
        const players = result.match(new RegExp(PLAYER, 'g'))?.length
        if (!players) return result
        // Without a picture there is nothing to see until the player is there, so it should not wait.
        const script = `/@bloddie/${players > pictures ? 'element' : 'client'}`
        return { html: result, tags: [{ tag: 'script', attrs: { type: 'module', src: script }, injectTo: 'head' }] }
      },
    },
  }
  return [main, loader]
}
