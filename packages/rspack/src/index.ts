/**
 * The plugin for Rspack, and for webpack 5, of which it uses nothing that Rspack lacks. `<bloddie-player
 * src="./hero.json">` in the templates of HtmlRspackPlugin or html-webpack-plugin or in webpack's own HTML entries, and `import hero from
 * './hero.json?bloddie'`, become what the core makes of them.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Compilation, Compiler, Module, RspackPluginInstance } from '@rspack/core'
import { QUERY } from '../../core/src/attributes.ts'
import { choices, type BloddieOptions } from '../../core/src/choice.ts'
import { fill, intoHead, mark, needsElement, type Page } from '../../core/src/pages.ts'
import { inline, PLAYER } from '../../core/src/scripts.ts'
import { nameOf } from './output.ts'

export type { BloddieOptions, CssLimits } from '../../core/src/choice.ts'

const NAME = 'bloddie'
/** What stands for `bloddie/element` in a page. */
const element = fileURLToPath(new URL('./element.js', import.meta.url))
const loader = fileURLToPath(new URL('./loader.js', import.meta.url))
const own = dirname(element)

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
    const all = choices(this.#options, () => ({ root: context, cache: join(context, 'node_modules/.cache/bloddie'), warn: (text) => logger.warn(text) }))

    options.module.rules.push({ test: /\.(json|lottie)$/, resourceQuery: /[?&]bloddie(&|$)/, type: 'javascript/auto', use: [{ loader, options: { choices: all } }] })
    options.resolve.alias = { ...(options.resolve.alias || {}), 'bloddie/element$': element }

    const pages = () => (options.plugins as unknown as HtmlPlugin[]).filter((plugin) => /^Html(Rspack|Webpack)Plugin$/.test(plugin?.constructor?.name))
    const known = new WeakMap<Compilation, Map<string, string>>()

    /** What the scripts of a page say, by its entries. Before modules are merged: there is no telling them apart later. */
    function scripts(compilation: Compilation, { chunks, excludeChunks = [] }: HtmlOptions) {
      const names = [...compilation.entries.keys()].filter((name) => name !== NAME && (Array.isArray(chunks) ? chunks.includes(name) : !excludeChunks.includes(name)))
      const cache = known.get(compilation) ?? new Map<string, string>()
      known.set(compilation, cache)
      const key = names.join()
      const found = cache.get(key)
      if (found !== undefined) return found
      let code = ''
      const seen = new Set<Module>()
      const walk = (module: Module | null | undefined) => {
        if (!module || seen.has(module)) return
        seen.add(module)
        const { resource } = module as { resource?: string }
        if (resource === element) return void (code += PLAYER)
        // What is ours says `bloddie-player` without a meaning.
        if (resource && (dirname(resource) === own || QUERY.test(resource))) return
        code += `${module.originalSource()?.source() ?? ''}\n`
        for (const { module: next } of compilation.moduleGraph.getOutgoingConnections(module)) walk(next)
      }
      for (const name of names) for (const dependency of compilation.entries.get(name)!.dependencies) walk(compilation.moduleGraph.getModule(dependency))
      cache.set(key, code)
      return code
    }

    /** Entries that are pages, which only webpack has. */
    const entries = (compilation: Compilation) =>
      [...compilation.entries].flatMap(([name, { dependencies }]) => {
        const module = dependencies[0] && compilation.moduleGraph.getModule(dependencies[0])
        const { resource: template, buildInfo } = (module ?? {}) as { resource?: string; buildInfo?: { htmlEntries?: Record<string, { entryName: string }[]> } }
        if (module?.type !== 'html' || !template || !existsSync(template)) return []
        const settings: HtmlOptions = { template, chunks: Object.values(buildInfo?.htmlEntries ?? {}).flat().map(({ entryName }) => entryName) }
        return [{ name, settings }]
      })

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
          if (!compilation.getAsset(file)) compilation.emitAsset(file, new compiler.webpack.sources.RawSource(Buffer.from(data as string)), { immutable: true, minimized: true, sourceFilename: name })
          return publicPath + file
        },
        async code() {
          return scripts(compilation, settings) + inline(html)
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
    // Webpack adds the scripts of HTML entries in this hook, too.
    compiler.hooks.finishMake.tapPromise({ name: NAME, stage: 100 }, async (compilation) => {
      if (compilation.compiler !== compiler) return
      let needed = false
      for (const settings of [...pages().map(optionsOf), ...entries(compilation).map(({ settings }) => settings)]) {
        const template = templateOf(settings, context)
        const html = typeof settings.templateContent === 'string' ? settings.templateContent : template && existsSync(template) ? readFileSync(template, 'utf8') : ''
        const [marked] = await mark([html], pageOf(compilation, html, settings, ''), { ...all, tell() {}, warn() {} })
        if (needsElement(marked!) && !scripts(compilation, settings).includes(PLAYER)) needed = true
      }
      if (!needed) return
      const dependency = compiler.webpack.EntryPlugin.createDependency(element)
      await new Promise<void>((done, fail) => compilation.addEntry(context, dependency, { name: NAME }, (error) => (error ? fail(error) : done())))
    })

    compiler.hooks.compilation.tap(NAME, (compilation) => {
      if (compilation.compiler !== compiler) return
      const files = () => [...(compilation.entrypoints.get(NAME)?.getFiles() ?? [])].filter((file) => /\.m?js$/.test(file))
      const publicPaths = new Map<string, string>()

      async function finish(html: string, name: string, settings: HtmlOptions, publicPath: string) {
        if (!/<bloddie-player\b/.test(html)) return html
        const page = pageOf(compilation, html, settings, publicPath)
        let [marked = ''] = await mark([html], page, all)
        if (needsElement(marked) && !scripts(compilation, settings).includes(PLAYER)) {
          if (!files().length) {
            compilation.warnings.push(new compiler.webpack.WebpackError(`${NAME}: ${name} has a <bloddie-player> that is not in its template. Add \`import 'bloddie/element'\` to its scripts.`))
          }
          const module = compiler.options.output.module || settings.scriptLoading === 'module'
          const tags = files().filter((file) => !marked.includes(file)).map((file) => `<script ${module ? 'type="module"' : 'defer'} src="${publicPath}${file}"></script>`)
          marked = intoHead(marked, tags.join(''))
        }
        return fill(marked, page, all)
      }

      const stage = compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONS
      compilation.hooks.processAssets.tapPromise({ name: NAME, stage }, async () => {
        for (const { name, settings } of entries(compilation)) {
          const made = [...(compilation.entrypoints.get(name)?.getEntrypointChunk().auxiliaryFiles ?? [])].find((file) => /\.html?$/.test(file))
          if (!made) continue
          const { publicPath: path } = compilation.outputOptions
          const publicPath = typeof path === 'string' && path !== 'auto' ? path : relative(dirname(made), '').replace(/(.)$/, '$1/')
          const html = await finish(compilation.getAsset(made)!.source.source().toString(), made, settings, publicPath)
          compilation.updateAsset(made, new compiler.webpack.sources.RawSource(html))
        }
      })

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
          data.html = await finish(data.html, data.outputName, optionsOf(data.plugin), publicPaths.get(data.outputName) ?? '')
          return data
        })
      }
    })

    compiler.hooks.done.tap(NAME, () => {
      const lines = all.report()
      const text = ['Lottie animations:', ...lines].join('\n  ')
      // Rsbuild keeps what plugins say to itself, unless it is an error.
      const rsbuild = options.plugins.some((plugin) => plugin?.constructor?.name.startsWith('Rsbuild'))
      if (lines.length) rsbuild ? console.log(text) : logger.info(text)
    })
  }
}
export default BloddiePlugin
