/**
 * The Vite plugin. In a build, `import hero from './hero.json?bloddie'` and `<bloddie-player src="./hero.json">`
 * in HTML get a compiled file and, where that works, a picture of the first frame. In development both play the
 * source.
 */
import { existsSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin, ResolvedConfig, Rolldown } from 'vite'
import type { Moment } from './compile.ts'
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
      if (id === '/@bloddie/client') return runtime + 'client.js'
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
      async handler(html, { filename }) {
        if (!/<bloddie-player\b/.test(html)) return
        const build = config.command === 'build'
        const url = (name: string) => (config.base === './' || !config.base ? relative(dirname(relative(config.root, filename)), name) || name : config.base + name)
        let left = PAGE
        let result = ''
        let at = 0
        for (const match of html.matchAll(TAG)) {
          const attributes = attributesOf(match[1]!)
          const { src } = attributes
          const path = src && !/^\w+:|^\/\//.test(src) ? [src[0] === '/' ? join(config.root, src) : join(dirname(filename), src), join(config.publicDir, src)].find((path) => existsSync(path)) : undefined
          if (!path || !/\.(json|lottie)$/.test(path)) continue
          const it = await get(path, attributes)
          const animation: CompiledAnimation = { src: src!, width: it.width, height: it.height }
          if (build) animation.src = url(emit.getFileName(file(it.name + it.extension, it.data))) + it.hash
          if (it.still) {
            animation.stillFrame = it.still.frame
            const inline = !build || (it.still.size <= limits.inline && it.still.size <= left)
            if (inline) left -= it.still.size
            animation.still = inline ? dataUri(it.still.svg) : url(emit.getFileName(file(it.name + '.svg', it.still.svg)))
          }
          let tag = match[0].replace(/(\ssrc\s*=\s*)("[^"]*"|'[^']*'|[^\s"'>]+)/, (_, before) => `${before}"${animation.src}"`)
          if (!('width' in attributes || 'height' in attributes) && it.width) tag = tag.replace(/\s*>$/, ` width="${it.width}" height="${it.height}">`)
          result += html.slice(at, match.index) + tag + picture(animation, attributes)
          at = match.index + match[0].length
        }
        const style = `<style>${css}</style>`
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
  return [main, loader]
}

/** Puts the loader into pages. Before Vite, which bundles it. */
const loader: Plugin = {
  name: 'bloddie:loader',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => (/<bloddie-player\b/.test(html) ? [{ tag: 'script', attrs: { type: 'module', src: '/@bloddie/client' }, injectTo: 'head' }] : undefined),
  },
}
