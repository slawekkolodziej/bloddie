/**
 * The Vite plugin. In a build, `<bloddie-player src="./hero.json">` in HTML becomes elements that only CSS moves if the
 * animation allows it, or else plays a compiled file without an engine if that is enough for the page. All others, and
 * `import hero from './hero.json?bloddie'`, stay what they are. All get, where that works, a picture of the first frame.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin, ResolvedConfig, Rolldown } from 'vite'
import { moduleUrls } from '../../player/src/worker/modules.ts'
import { choose, contentOf, isRuntime, line, needsPlayer, playerOf, runtimeCode, unmarked, type Tag } from './choose.ts'
import { asksToCompile, compile, type Compiled } from './compiled.ts'
import type { Moment } from './convert.ts'
import { ends, needsEngine, segmentOf, write, type Attributes, type Render } from './elements.ts'
import { css, picture, type BuiltAnimation } from './markup.ts'
import { dataUri, kb, prepare, type Limits, type Prepared } from './prepare.ts'
import { codeOf, mention } from './scripts.ts'

export type { BuiltAnimation } from './markup.ts'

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

/** What stands for `bloddie/element` in a page, and the player itself. */
const element = fileURLToPath(new URL('../dist/element.js', import.meta.url))
const player = fileURLToPath(new URL('.', import.meta.resolve('bloddie')))
const ELEMENT = '/@bloddie/element'
const QUERY = /\.(json|lottie)\?(.*&)?bloddie(&|$)/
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
  /** What came of a file, and of which content. */
  const done = new Map<string, { source: Buffer; it: Promise<Prepared> }>()
  const reports = new Set<string>()

  const building = () => config.command === 'build'
  /** In development, only what asks for CSS: whether a script needs the player is known from a whole build alone. */
  const decides = (attributes: Attributes) => building() || forced(attributes)
  /** Files that were compiled, by their name. */
  const compiled = new Map<string, { source: Buffer; it: Promise<Compiled> }>()
  function compileOnce(path: string) {
    const source = readFileSync(path)
    let known = compiled.get(path)
    if (!known?.source.equals(source)) compiled.set(path, (known = { source, it: compile(path, source, join(config.cacheDir, 'bloddie')) }))
    return known!.it
  }

  function get(file: string, attributes: Attributes) {
    const moment = options.still === false ? undefined : momentOf(attributes)
    const segment = decides(attributes) && !refusal(attributes) ? segmentOf(attributes) : undefined
    const key = file + JSON.stringify([moment, segment])
    const source = readFileSync(file)
    let known = done.get(key)
    if (!known?.source.equals(source)) done.set(key, (known = { source, it: prepare(file, source, moment, limits, segment) }))
    return known!.it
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

  const file = (name: string, source: Uint8Array | string) => emit.emitFile({ type: 'asset', name, source })

  /** The elements, with their images in files, of which `at` makes a URL. In development there are no such files. */
  function placed({ name, elements }: Prepared, at: (ref: string) => string) {
    const { html, css, width, height, seconds, rests, settings, images } = elements!
    const urls = images.map(({ type, data }) => (building() ? at(file(`${name}.${type}`, data)) : `data:image/${type};base64,${data.toString('base64')}`))
    return { html: html.replace(/bloddie:(\d+)/g, (_, i) => urls[i]!), css, width, height, seconds, rests, settings }
  }

  /** The animations in a page whose files are there: where their tags are, and what they need. */
  async function* tags(html: string, page: string): AsyncGenerator<Tag> {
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

    config: () => ({ optimizeDeps: { exclude: ['bloddie', '@bloddie/vite'] } }),

    configResolved(resolved) {
      config = resolved
      const { assetsInlineLimit: usual } = resolved.build
      // Inlined, the rarely needed parts of the worker would always be downloaded, a third larger.
      resolved.build.assetsInlineLimit = (path, content) =>
        path.startsWith(player) ? false : typeof usual === 'function' ? usual(path, content) : content.length < usual
    },

    buildStart() {
      emit = this as unknown as Rolldown.PluginContext
      done.clear()
      reports.clear()
    },

    // Pages are made here, and Rollup, which Vite had before version 8, only takes files for them from this moment on.
    generateBundle: {
      order: 'pre',
      handler() {
        emit = this as unknown as Rolldown.PluginContext
      },
    },

    async resolveId(id, importer) {
      if (id === ELEMENT || id === 'bloddie/element') return element
      if (isRuntime(id)) return id
      if (!QUERY.test(id)) return
      const [path, query] = id.split('?')
      const found = await this.resolve(path!, importer, { skipSelf: true })
      return found && `${found.id}?${query}`
    },

    async load(id) {
      const code = runtimeCode(id, (path) => (building() ? `__VITE_ASSET__${file(...contentOf(path))}__` : `${config.base}@fs${path}`))
      if (code) return code
      if (!QUERY.test(id)) return
      const [path, query] = id.split('?') as [string, string]
      this.addWatchFile(path)
      const attributes: Attributes = Object.fromEntries(new URLSearchParams(query))
      // Who imports it may do anything with it, so CSS has to be asked for. How it plays is up to `markup()`.
      const wanted = forced(attributes)
      const it = await get(path, wanted ? { ...attributes, autoplay: '' } : { ...attributes, render: 'engine' })
      const all: BuiltAnimation = { src: '', width: it.width, height: it.height }
      const build = building()
      let first = ''
      const name = relative(config.root, path)
      const no = wanted ? (it.elements ? undefined : it.elementsProblem) : 'an import has to ask for it with "&render=css"'
      if (build) reports.add(line(name, it, no))
      else if (wanted && no) config.logger.warnOnce(`${name} needs the player and is not CSS: ${no}`)
      if (asksToCompile(attributes)) config.logger.warnOnce(`${name} is not compiled: only animations in HTML can be, an import gets the engine`)
      if (it.elements) {
        all.elements = placed(it, (ref) => `__VITE_ASSET__${ref}__`)
        return { code: `export default ${JSON.stringify(all)}`, moduleType: 'js' as const }
      }
      if (build) all.src = `__VITE_ASSET__${file(it.name + it.extension, it.data)}__`
      else first = `import src from ${JSON.stringify(`${path}?url`)}\n`
      if (it.still) {
        all.stillFrame = it.still.frame
        const inline = !build || it.still.size <= limits.inline
        all.still = inline ? dataUri(it.still.svg) : `__VITE_ASSET__${file(it.name + '.svg', it.still.svg)}__`
      }
      if (it.still) first += `import ${JSON.stringify(join(element, '../still.css'))}\n`
      return { code: `${first}export default { ...${JSON.stringify(all)}${build ? '' : ', src'} }`, moduleType: 'js' as const }
    },

    transformIndexHtml: {
      // After Vite: it would not find files that this has only just made.
      order: 'post',
      async handler(html, { filename, bundle }) {
        if (!/<bloddie-player\b/.test(html)) return
        const build = building()
        const url = (name: string) => (config.base === './' || !config.base ? relative(dirname(relative(config.root, filename)), name) || name : config.base + name)
        /** A file of the player, which Vite has given another name. */
        const part = (name: string) => {
          // Vite bundles the worker once more, so its content is not that of ours.
          if (name === 'worker.js') return Object.keys(bundle ?? {}).filter((name) => /\bworker-[\w-]+\.js$/.test(name)).map(url)[0]
          const source = readFileSync(player + name)
          const same = Object.values(bundle ?? {}).find((file) => file.type === 'asset' && source.equals(Buffer.from(file.source)))
          return same && url(same.fileName)
        }
        const styles = new Set<string>()
        const urgent = new Set<string | undefined>()
        const modules = new Set<string | undefined>()
        let worker: string | undefined
        /** Whether nothing urgent has to be downloaded for who wants less motion; see `rest` in element.ts. */
        let restful = true
        let left = PAGE
        let result = ''
        let at = 0
        for await (const { match, attributes, path, it } of tags(html, filename)) {
          const { src } = attributes
          const files = playerOf(match[0])
          if (it.elements && 'data-css' in attributes) {
            const { styles: all, html: inside } = write(placed(it, (ref) => url(emit.getFileName(ref))), attributes)
            const fresh = all.filter((style) => !styles.has(style))
            fresh.forEach((style) => styles.add(style))
            result += html.slice(at, match.index) + match[0].replace(SRC, '') + (fresh.length ? `<style>${fresh.join('')}</style>` : '') + inside
            at = match.index + match[0].length
            continue
          }
          const animation: BuiltAnimation = { src: src!, width: it.width, height: it.height }
          const emitted = (name: string, data: Uint8Array) => url(emit.getFileName(file(name, data)))
          if (files) {
            const { data } = (await compileOnce(path)).film!
            animation.src = build ? emitted(it.name + '.bin', data) : `data:application/octet-stream;base64,${Buffer.from(data).toString('base64')}`
          } else if (build) animation.src = emitted(it.name + it.extension, it.data)
          if (it.still) {
            animation.stillFrame = it.still.frame
            // Behind the hints, a picture in a file of its own would come late.
            const most = Math.min(left, 'priority' in attributes ? limits.inline * 4 : limits.inline)
            const inline = !build || it.still.size <= most
            if (inline) left -= it.still.size
            animation.still = inline ? dataUri(it.still.svg) : url(emit.getFileName(file(it.name + '.svg', it.still.svg)))
          }
          if (build && 'priority' in attributes) {
            restful &&= !!it.still && 'autoplay' in attributes && attributes['reduced-motion'] !== 'ignore'
            if (files) {
              worker = emitted(...contentOf(files.worker))
              urgent.add(emitted(...contentOf(files.wasm))).add(animation.src)
            } else {
              worker = part('worker.js')
              urgent.add(part('engine.wasm')).add(animation.src)
              Object.keys(moduleUrls).forEach((name, i) => it.modules & (1 << i) && modules.add(part(name + '.wasm')))
            }
          }
          let tag = unmarked(match[0]).replace(SRC, () => ` src="${animation.src}"`)
          if (!('width' in attributes || 'height' in attributes) && it.width) tag = tag.replace(/\s*>$/, ` width="${it.width}" height="${it.height}">`)
          result += html.slice(at, match.index) + tag + picture(animation, attributes)
          at = match.index + match[0].length
        }
        const list = (urls: Set<string | undefined>) => JSON.stringify([...urls].filter(Boolean)).replace(/</g, '\\u003c')
        // Before any stylesheet, which scripts wait for. See `bloddieEarly` in the player's page.ts.
        const first = worker ? `worker:fetch(${JSON.stringify(worker)}).then(r=>r.arrayBuffer())` : ''
        // The worker finds modules in the HTTP cache. Safari does not while they are still on their way, and would
        // download them again; it has no requestIdleCallback.
        const late = modules.size ? `;if(self.requestIdleCallback)for(let u of${list(modules)})fetch(u)` : ''
        const start = `bloddieEarly={${first}};for(let u of${list(urgent)})bloddieEarly[new URL(u,document.baseURI).href]=fetch(u)${late}`
        const early = urgent.size ? `<script>${restful ? `if(!matchMedia('(prefers-reduced-motion:reduce)').matches){${start}}` : start}</script>` : ''
        result += html.slice(at)
        if (!needsPlayer(result)) return result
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

  /** Decides what becomes of the animations, and starts the player for those that need one. Before Vite, which bundles it. */
  const loader: Plugin = {
    name: 'bloddie:loader',
    transformIndexHtml: {
      order: 'pre',
      async handler(html, { filename }) {
        if (!/<bloddie-player\b/.test(html)) return
        let known: string | undefined
        const code = async () => (known ??= await codeOf(html, filename, config.publicDir, [element, player], emit))
        let left = cssLimits.page
        const { html: result, script } = await choose(html, tags(html, filename), {
          building: building(),
          render: options.render ?? 'raster',
          async objection({ attributes, it }) {
            if (!decides(attributes)) return 'nobody asked for it'
            const no = objection(attributes, it, left)
            if (no !== undefined) return no
            const name = forced(attributes) ? undefined : mention(await code(), attributes)
            if (name) return `a script mentions "${name}"`
            left -= it.elements!.size
          },
          code,
          compile: compileOnce,
          name: (path) => relative(config.root, path),
          report: (line) => reports.add(line),
          warn: (line) => config.logger.warnOnce(line),
        })
        if (!needsPlayer(result)) return result
        return { html: result, tags: [{ tag: 'script', attrs: { type: 'module', src: script ?? ELEMENT }, injectTo: 'head' }] }
      },
    },
  }
  return [main, loader]
}
