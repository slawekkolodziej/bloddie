/**
 * The plugin for Rspack, and for webpack 5, of which it uses nothing that Rspack lacks. `<bloddie-player
 * src="./hero.json">` in the templates of HtmlRspackPlugin or html-webpack-plugin, and `import hero from
 * './hero.json?bloddie'`, become what the core makes of them.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Compilation, Compiler, Module, RspackPluginInstance } from '@rspack/core'
import { needsPlayer } from '../../core/src/attributes.ts'
import { choices, type BloddieOptions } from '../../core/src/choice.ts'
import { fill, intoHead, mark, type Page } from '../../core/src/pages.ts'
import { nameOf } from './output.ts'

export type { BloddieOptions, CssLimits } from '../../core/src/choice.ts'

const NAME = 'bloddie'
/** What stands for `bloddie/element` in a page. */
const element = fileURLToPath(new URL('./element.js', import.meta.url))
const loader = fileURLToPath(new URL('./loader.js', import.meta.url))

/** HtmlRspackPlugin or html-webpack-plugin, one for each page. */
interface HtmlPlugin {
  options?: HtmlOptions
  userOptions?: HtmlOptions
  /** Where Rspack has them until it runs. */
  _args?: [HtmlOptions?]
  constructor: { name: string; getCompilationHooks?(compilation: Compilation): HtmlHooks; getHooks?(compilation: Compilation): HtmlHooks }
}
interface HtmlOptions {
  template?: string
  templateContent?: unknown
  chunks?: 'all' | string[]
  excludeChunks?: string[]
  scriptLoading?: string
  cache?: boolean
}
interface HtmlData {
  html: string
  outputName: string
  publicPath: string
  plugin: HtmlPlugin
  assetTags: { scripts: { attributes: Record<string, unknown> }[] }
}
type HtmlHooks = Record<'alterAssetTags' | 'beforeEmit', { tapPromise(options: { name: string; stage: number }, run: (data: HtmlData) => Promise<HtmlData>): void }>

/** What the scripts of a page say, and whether they bring the player themselves. */
interface Scripts {
  code: string
  player: boolean
}

const optionsOf = ({ options, userOptions, _args }: HtmlPlugin): HtmlOptions => ({ ..._args?.[0], ...userOptions, ...options })

/** html-webpack-plugin puts a loader before the path. */
const templateOf = (options: HtmlOptions, context: string) => (options.template ? resolve(context, options.template.replace(/^.*!/, '').replace(/\?.*$/, '')) : undefined)

export class BloddiePlugin implements RspackPluginInstance {
  readonly #options: BloddieOptions

  constructor(options: BloddieOptions = {}) {
    this.#options = options
  }

  apply(compiler: Compiler) {
    const { context, options } = compiler
    const logger = compiler.getInfrastructureLogger(NAME)
    // All modules are known before any page is written, also in development.
    const all = choices(this.#options, () => ({ root: context, whole: true, warn: (text) => logger.warn(text) }))

    options.module.rules.push({ test: /\.(json|lottie)$/, resourceQuery: /[?&]bloddie(&|$)/, type: 'javascript/auto', use: [{ loader, options: { choices: all } }] })
    options.resolve.alias = { ...(options.resolve.alias || {}), 'bloddie/element$': element }

    const pages = () => (options.plugins as unknown as HtmlPlugin[]).filter((plugin) => /^Html(Rspack|Webpack)Plugin$/.test(plugin?.constructor?.name))
    const known = new WeakMap<Compilation, Map<string, Scripts>>()

    /** By the entries of the page. Before modules are merged: there is no telling them apart later. */
    function scripts(compilation: Compilation, { chunks, excludeChunks = [] }: HtmlOptions) {
      const names = [...compilation.entries.keys()].filter((name) => name !== NAME && (Array.isArray(chunks) ? chunks.includes(name) : !excludeChunks.includes(name)))
      const cache = known.get(compilation) ?? new Map<string, Scripts>()
      known.set(compilation, cache)
      const key = names.join()
      let found = cache.get(key)
      if (found) return found
      found = { code: '', player: false }
      const seen = new Set<Module>()
      const walk = (module: Module | null | undefined) => {
        if (!module || seen.has(module)) return
        seen.add(module)
        const { resource } = module as { resource?: string }
        if (resource === element) return void (found!.player = true)
        found!.code += `${module.originalSource()?.source() ?? ''}\n`
        for (const { module: next } of compilation.moduleGraph.getOutgoingConnections(module)) walk(next)
      }
      for (const name of names) for (const dependency of compilation.entries.get(name)!.dependencies) walk(compilation.moduleGraph.getModule(dependency))
      cache.set(key, found)
      return found
    }

    function pageOf(compilation: Compilation, html: string, settings: HtmlOptions, publicPath: string): Page {
      const template = templateOf(settings, context)
      return {
        find(src) {
          const path = (src[0] === '/' ? [join(context, src), join(context, 'public', src)] : [join(template ? dirname(template) : context, src)]).find((path) => existsSync(path))
          if (path) compilation.fileDependencies.add(path)
          return path
        },
        put(name, data) {
          const file = nameOf(compilation, name, data)
          if (!compilation.getAsset(file)) compilation.emitAsset(file, new compiler.webpack.sources.RawSource(Buffer.from(data as string)), { immutable: true, sourceFilename: name })
          return publicPath + file
        },
        async code() {
          const inline = [...html.matchAll(/<script\b[^>]*>([^]*?)<\/script>/gi)].map((match) => match[1])
          return scripts(compilation, settings).code + inline.join('\n')
        },
        part(name) {
          const is = (path: string | undefined) => !!path && path.replace(/\\/g, '/').endsWith(`/dist/${name}`)
          // The worker is a chunk, as it was bundled once more.
          if (name.endsWith('.js')) {
            for (const chunk of compilation.chunks) {
              for (const module of compilation.chunkGraph.getChunkModules(chunk)) {
                if (is((module as { resource?: string }).resource)) return publicPath + [...chunk.files].find((file) => /\.m?js$/.test(file))
              }
            }
            return
          }
          const found = compilation.getAssets().find(({ info }) => is(info.sourceFilename && '/' + info.sourceFilename))
          return found && publicPath + found.name
        },
      }
    }

    // Once the scripts are known, but in time for one more: the player, if a page needs it and does not bring it.
    compiler.hooks.finishMake.tapPromise(NAME, async (compilation) => {
      if (compilation.compiler !== compiler) return
      let needed = false
      for (const plugin of pages()) {
        const settings = optionsOf(plugin)
        const template = templateOf(settings, context)
        const html = typeof settings.templateContent === 'string' ? settings.templateContent : template && existsSync(template) ? readFileSync(template, 'utf8') : ''
        if (needsPlayer(await mark(html, pageOf(compilation, html, settings, ''), all)) && !scripts(compilation, settings).player) needed = true
      }
      if (!needed) return
      const dependency = compiler.webpack.EntryPlugin.createDependency(element)
      await new Promise<void>((done, fail) => compilation.addEntry(context, dependency, { name: NAME }, (error) => (error ? fail(error) : done())))
    })

    compiler.hooks.compilation.tap(NAME, (compilation) => {
      if (compilation.compiler !== compiler) return
      const files = () => [...(compilation.entrypoints.get(NAME)?.getFiles() ?? [])].filter((file) => /\.m?js$/.test(file))
      const publicPaths = new Map<string, string>()
      for (const Html of new Set(pages().map((plugin) => plugin.constructor))) {
        const hooks = (Html.getCompilationHooks ?? Html.getHooks)!.call(Html, compilation)
        // The plugin for HTML puts all entries into all pages, but the player only belongs into some.
        hooks.alterAssetTags.tapPromise({ name: NAME, stage: 0 }, async (data) => {
          publicPaths.set(data.outputName, data.publicPath)
          const { chunks } = optionsOf(data.plugin)
          const others = [...compilation.entrypoints].filter(([name]) => name !== NAME && (!Array.isArray(chunks) || chunks.includes(name))).flatMap(([, entry]) => entry.getFiles())
          const own = files().filter((file) => !others.includes(file))
          data.assetTags.scripts = data.assetTags.scripts.filter(({ attributes }) => !own.some((file) => `${attributes.src}`.split('?')[0]!.endsWith(file)))
          return data
        })
        hooks.beforeEmit.tapPromise({ name: NAME, stage: -100 }, async (data) => {
          if (!/<bloddie-player\b/.test(data.html)) return data
          const settings = optionsOf(data.plugin)
          const publicPath = publicPaths.get(data.outputName) ?? ''
          const page = pageOf(compilation, data.html, settings, publicPath)
          const marked = await mark(data.html, page, all)
          data.html = await fill(marked, page, all)
          if (!needsPlayer(marked) || scripts(compilation, settings).player) return data
          if (!files().length) {
            const error = new compiler.webpack.WebpackError(`${NAME}: ${data.outputName} has a <bloddie-player> that is not in its template. Add \`import 'bloddie/element'\` to its scripts.`)
            compilation.warnings.push(error)
            return data
          }
          const module = compiler.options.output.module || settings.scriptLoading === 'module'
          const tags = files().filter((file) => !data.html.includes(file)).map((file) => `<script ${module ? 'type="module"' : 'defer'} src="${publicPath}${file}"></script>`)
          data.html = intoHead(data.html, tags.join(''))
          return data
        })
      }
    })

    compiler.hooks.done.tap(NAME, () => {
      const lines = all.report()
      if (lines.length) logger.info(['Lottie animations:', ...lines].join('\n  '))
    })
  }
}
export default BloddiePlugin
