/**
 * The Vite plugin. In a build, `import hero from './hero.json?bloddie'` and `<bloddie-player src="./hero.json">`
 * in HTML get a compiled file and, where that works, a picture of the first frame. In development both play the
 * source.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin, ResolvedConfig, Rolldown } from 'vite'
import type { Moment } from './compile.ts'
import { moduleUrls } from '../../player/src/worker/modules.ts'
import { css, picture, type CompiledAnimation } from './markup.ts'
import { dataUri, prepare, type Limits, type Prepared } from './prepare.ts'

export type { CompiledAnimation } from './markup.ts'

export interface BloddieOptions {
  /** `false` leaves out the pictures of first frames. */
  still?: boolean | Partial<Limits>
}

const DEFAULTS: Limits = { inline: 4096, most: 40_000 }
/** What all pictures of one page may add to it. */
const PAGE = 12_000

const names = Object.keys(moduleUrls)
const runtime = fileURLToPath(new URL('../dist/runtime/', import.meta.url))
const QUERY = /\.(json|lottie)\?(.*&)?bloddie(&|$)/
const TAG = /<bloddie-player((?:\s+[^\s=>"']+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*>/g
const ATTRIBUTE = /([^\s=>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g

function attributesOf(text: string) {
  const all: Record<string, string> = {}
  for (const [, name, a, b, c] of text.matchAll(ATTRIBUTE)) all[name!] = (a ?? b ?? c ?? '').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
  return all
}

/** Which frame shows first, by the options of the player. */
function momentOf({ still, segment, loop, direction }: Record<string, string | undefined>): Moment | undefined {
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
  let config: ResolvedConfig
  let emit: Rolldown.PluginContext
  const done = new Map<string, Promise<Prepared>>()
  const reports = new Map<string, string>()

  function get(file: string, attributes: Record<string, string | undefined>) {
    const moment = options.still === false ? undefined : momentOf(attributes)
    const key = file + JSON.stringify(moment)
    if (!done.has(key)) {
      done.set(key, prepare(file, moment, limits))
      done.get(key)!.then(({ report }) => reports.set(relative(config.root, file), report), () => {})
    }
    return done.get(key)!
  }

  const file = (name: string, source: Uint8Array | string) => emit.emitFile({ type: 'asset', name, source })

  /** The animations in a page whose files are there: where their tags are, and what they need. */
  async function* tags(html: string, page: string) {
    for (const match of html.matchAll(TAG)) {
      const attributes = attributesOf(match[1]!)
      const { src } = attributes
      if (!src || !/\.(json|lottie)$/.test(src) || /^\w+:|^\/\//.test(src)) continue
      const path = [src[0] === '/' ? join(config.root, src) : join(dirname(page), src), join(config.publicDir, src)].find((path) => existsSync(path))
      if (path) yield { match, attributes, it: await get(path, attributes) }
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
      const it = await get(path, Object.fromEntries(new URLSearchParams(query)))
      const all: CompiledAnimation = { src: '', width: it.width, height: it.height }
      const build = config.command === 'build'
      let first = ''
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
        const hints = new Set<string | undefined>()
        let compiled = true
        let urgent = false
        let left = PAGE
        let result = ''
        let at = 0
        for await (const { match, attributes, it } of tags(html, filename)) {
          const { src } = attributes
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
          let tag = match[0].replace(/(\ssrc\s*=\s*)("[^"]*"|'[^']*'|[^\s"'>]+)/, (_, before) => `${before}"${animation.src}"`)
          if (!('width' in attributes || 'height' in attributes) && it.width) tag = tag.replace(/\s*>$/, ` width="${it.width}" height="${it.height}">`)
          result += html.slice(at, match.index) + tag + picture(animation, attributes)
          at = match.index + match[0].length
        }
        // With other animations on the page, only the browser finds out which of the two cores it takes.
        if (hints.size && compiled && !html.slice(at).includes('<bloddie-player')) hints.add(part('lean.wasm'))
        const urls = JSON.stringify([...hints].filter(Boolean)).replace(/</g, '\\u003c')
        // With a picture there already, what the rest of the page still needs comes first.
        const rank = urgent ? '' : ',{priority:"low"}'
        // Before any stylesheet, which scripts wait for. See `bloddieEarly` in the player's page.ts.
        // The worker's script can only come from the HTTP cache. Browsers ask for it last, and all else waits for it.
        const worker = part('worker.js')
        const first = worker ? `worker:fetch(${JSON.stringify(worker)}${rank}).then(r=>r.arrayBuffer())` : ''
        const early = hints.size ? `<script>bloddieEarly={${first}};for(let u of${urls})bloddieEarly[u=new URL(u,document.baseURI).href]=fetch(u${rank})</script>` : ''
        const style = `${early}<style>${css}</style>`
        result += html.slice(at)
        // Early, so that every style of the page wins, but the charset has to be within the first kilobyte.
        const place = [/<meta\s+charset[^>]*>/i, /<head[^>]*>/i, /<html[^>]*>/i, /^/].find((place) => place.test(result))!
        return result.replace(place, (before) => before + style)
      },
    },

    closeBundle() {
      if (!reports.size) return
      config.logger.info('\nLottie animations:')
      for (const [name, report] of reports) config.logger.info(`  ${name}: ${report}`)
      reports.clear()
    },
  }

  /** What starts the player. Before Vite, which bundles it. */
  const loader: Plugin = {
    name: 'bloddie:loader',
    transformIndexHtml: {
      order: 'pre',
      async handler(html, { filename }) {
        let left = html.match(/<bloddie-player\b/g)?.length
        if (!left) return
        // Without a picture there is nothing to see until the player is there, so it should not wait.
        for await (const { it, attributes } of tags(html, filename)) if (it.still && !('priority' in attributes)) left--
        return [{ tag: 'script', attrs: { type: 'module', src: `/@bloddie/${left ? 'element' : 'client'}` }, injectTo: 'head' }]
      },
    },
  }
  return [main, loader]
}
