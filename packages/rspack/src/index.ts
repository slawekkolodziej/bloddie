/**
 * The plugin for Rspack, and for webpack 5, of which it uses nothing that Rspack lacks. `<bloddie-player
 * src="./hero.json">` in the templates of HtmlRspackPlugin or html-webpack-plugin or in webpack's own HTML entries, and `import hero from
 * './hero.json?bloddie'`, become what the core makes of them.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Compilation, Compiler, Module } from '@rspack/core'
import { choices, type BloddieOptions } from '../../core/src/choice.ts'
import { writtenFor } from '../../core/src/auto.ts'
import { fill, intoHead, mark, needsElement, type Page } from '../../core/src/pages.ts'
import { autoImport, codeOf, compiledImport, follow, inline, rivImport, slashes, withPage, type Said } from '../../core/src/scripts.ts'
import { isOurs, playerFolder } from '../../core/src/vite.ts'
import { APP, AUTO, CSS_APP, SHOWN } from './app.ts'
import { nameOf } from './output.ts'

export type { BloddieOptions, CssLimits } from '../../core/src/choice.ts'

const NAME = 'bloddie'
/** What stands for `bloddie/element` in a page. */
const element = fileURLToPath(new URL('./element.js', import.meta.url))
const loader = fileURLToPath(new URL('./loader.js', import.meta.url))
const app = fileURLToPath(new URL('./app.js', import.meta.url))
const own = dirname(element) + sep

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

/** The entries of a page. */
const namesOf = (compilation: Compilation, { chunks, excludeChunks = [] }: HtmlOptions) =>
  [...compilation.entries.keys()].filter((name) => name !== NAME && (Array.isArray(chunks) ? chunks.includes(name) : !excludeChunks.includes(name)))

/** For the `plugins` of Rspack or webpack. Its types need neither, as nobody has both. */
export class BloddiePlugin {
  readonly #options: BloddieOptions

  constructor(options: BloddieOptions = {}) {
    this.#options = options
  }

  apply(given: object) {
    const compiler = given as Compiler
    const { context, options } = compiler
    const player = playerFolder()
    // Without a mode it is a build, too.
    const production = (options.mode ?? 'production') === 'production'
    const logger = compiler.getInfrastructureLogger(NAME)
    // Rsbuild keeps what plugins say to itself, unless it is an error.
    const say = (text: string) => (options.plugins.some((plugin) => plugin?.constructor?.name.startsWith('Rsbuild')) ? console.log(text) : logger.info(text))
    // All modules are known before any page is written, also in development.
    const all = choices(this.#options, () => ({ root: context, cache: join(context, 'node_modules/.cache/bloddie'), call: 'new BloddiePlugin', warn: (text) => logger.warn(text), say }))

    /** The files in the HTML of a page, by its first entry. */
    const shown = new Map<string, string[]>()
    options.module.rules.push({ test: /\.(json|lottie|riv)$/, resourceQuery: /[?&]bloddie(&|$)/, type: 'javascript/auto', use: [{ loader, options: { choices: all, element } }] })
    options.module.rules.push({ resourceQuery: new RegExp(`^\\?(${[APP, AUTO, CSS_APP].map((it) => it.slice(1)).join('|')})$`), type: 'javascript/auto', use: [{ loader: app, options: { choices: all, element } }] })
    options.module.rules.push({ resourceQuery: new RegExp(`^\\${SHOWN}`), type: 'javascript/auto', use: [{ loader: app, options: { choices: all, shown } }] })
    // Whatever other rules say: inlined, the rarely needed parts of the worker would always be downloaded, a third larger.
    options.module.rules.push({ include: [player, own], dependency: 'url', type: 'asset/resource' })
    // optimized.js and riv.js refer to the same workers and wasm as tags and
    // compiled imports. Give all three the same file name, even after minification.
    const players = ['compiled', 'riv'].map(folder => join(player, 'plugins', folder) + sep)
    options.module.rules.push({ include: players, dependency: 'url', type: 'javascript/auto', use: [app] })
    // Each import brings its player, so the components of the package must not bring the engine to all of them.
    options.resolve.alias = { ...(options.resolve.alias || {}), 'bloddie/element$': element, [`${player}engine.js`]: false }

    const pages = () => (options.plugins as unknown as HtmlPlugin[]).filter((plugin) => /^Html(Rspack|Webpack)Plugin$/.test(plugin?.constructor?.name))
    // Else an edited animation is not a reason to write the page again.
    for (const { options, userOptions, _args } of pages()) for (const it of [options, userOptions, _args?.[0]]) if (it) it.cache = false
    const known = new WeakMap<Compilation, Map<string, Promise<Said>>>()

    /** What the scripts of a page say, by its entries. Before modules are merged: there is no telling them apart later. */
    function scripts(compilation: Compilation, settings: HtmlOptions) {
      const names = namesOf(compilation, settings)
      const cache = known.get(compilation) ?? new Map<string, Promise<Said>>()
      known.set(compilation, cache)
      const key = names.join()
      const { moduleGraph } = compilation
      const starts = names.flatMap((name) => compilation.entries.get(name)!.dependencies.flatMap((dependency) => moduleGraph.getModule(dependency) ?? []))
      const found = cache.get(key) ?? follow<Module>(starts, {
        auto: all.auto.free,
        at: (module) => (module as { resource?: string }).resource ?? '',
        isOurs: (id) => isOurs(id, [own, player]),
        name: (path) => relative(context, path),
        read: async (module) => ({
          code: module.originalSource()?.source().toString(),
          imports: [...moduleGraph.getOutgoingConnections(module)].flatMap(({ module }) => module ?? []),
        }),
      })
      cache.set(key, found)
      return found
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

    function pageOf(compilation: Compilation, html: string, settings: HtmlOptions, publicPath: string, found?: Set<string>): Page {
      const template = templateOf(settings, context)
      return {
        find(src) {
          const path = (src[0] === '/' ? [join(context, src), join(context, 'public', src)] : [join(template ? dirname(template) : context, src)]).find((path) => existsSync(path))
          if (path) {
            compilation.fileDependencies.add(path)
            found?.add(path)
          }
          return path
        },
        put(name, data) {
          const file = nameOf(compilation, name, data)
          if (!compilation.getAsset(file)) compilation.emitAsset(file, new compiler.webpack.sources.RawSource(Buffer.from(data as string)), { immutable: true, minimized: true, sourceFilename: name })
          return publicPath + file
        },
        said: async () => withPage(all.auto.settled(await scripts(compilation, settings)), template ? relative(context, template) : 'the page', html),
        part(name) {
          const is = (path: string | undefined) => !!path && slashes(path).endsWith(`/dist/${name}`)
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

    /** All pages, before they are made. */
    const sites = (compilation: Compilation) =>
      [...pages().map(optionsOf), ...entries(compilation).map(({ settings }) => settings)].map((settings) => {
        const template = templateOf(settings, context)
        return { settings, html: typeof settings.templateContent === 'string' ? settings.templateContent : template && existsSync(template) ? readFileSync(template, 'utf8') : '' }
      })
    /** Whether tags need the live player, and no script brings it. */
    const lacksElement = async (compilation: Compilation, marked: string, settings: HtmlOptions) => {
      const said = all.auto.settled(await scripts(compilation, settings))
      const brought = said.element || (said.compiled.length > 0 && all.app()?.backend === 'raster') || (said.rivs.length > 0 && all.rivApp() === 'linked')
      return needsElement(marked, writtenFor(said)) && !brought && !marked.includes('data-compiled="auto/')
    }
    /** Says nothing yet. */
    const quiet = { ...all, tell() {}, warn() {} }

    // Once the scripts are known, but in time for one more: the player, if a page needs it and does not bring it.
    // Webpack adds the scripts of HTML entries in this hook, too.
    compiler.hooks.finishMake.tapPromise({ name: NAME, stage: 100 }, async (compilation) => {
      if (compilation.compiler !== compiler) return
      let needed = false
      shown.clear()
      const compiled: Said['compiled'] = []
      const rivs: Said['rivs'] = []
      const code: string[] = []
      const bringing = [...compilation.modules].flatMap((module) => (module as { resource?: string }).resource ?? [])
      all.auto.start()
      if (bringing.some((it) => compiledImport(it) || autoImport(it) || rivImport(it))) {
        // By entry, as Rspack also keeps modules that nobody imports any more.
        const saids = await Promise.all([...compilation.entries.keys()].map((name) => scripts(compilation, { chunks: [name] })))
        // What tags need counts for the imports next to them, too.
        if (saids.some(({ auto }) => auto.length)) for (const { html, settings } of sites(compilation)) await mark([html], pageOf(compilation, html, settings, ''), quiet)
        await all.auto.decide(saids, production)
        for (const said of saids.map(all.auto.settled)) {
          compiled.push(...said.compiled)
          rivs.push(...said.rivs)
          code.push(codeOf(said))
        }
      }
      // Some may be gone since the last time.
      all.shared.clear()
      all.rivs.clear()
      rivs.filter((it) => it.render === 'canvas').forEach(all.shareRiv)
      for (const { path, backend, colors } of compiled) all.share(path, backend, colors, true)
      for (const { html, settings } of sites(compilation)) {
        code.push(inline(html))
        const found = new Set<string>()
        const [marked] = await mark([html], pageOf(compilation, html, settings, '', found), quiet)
        if (await lacksElement(compilation, marked!, settings)) needed = true
        const [name] = namesOf(compilation, settings)
        if (found.size && name) shown.set(name, [...(shown.get(name) ?? []), ...found])
      }
      // In development the next edit may bring another one.
      if (compiled.length) await all.settle(code.join('\n'), !production)
      if (rivs.length) await all.settleRiv(!production)
      for (const query of [APP, CSS_APP, AUTO]) {
        for (const start of [...compilation.modules].filter((module) => (module as { resource?: string }).resource?.endsWith(query))) {
          await new Promise<void>((done, fail) => compilation.rebuildModule(start, (error) => (error ? fail(error) : done())))
        }
      }
      const add = (request: string, name: string) =>
        new Promise<void>((done, fail) => compilation.addEntry(context, compiler.webpack.EntryPlugin.createDependency(request), { name }, (error) => (error ? fail(error) : done())))
      if (needed) await add(element, NAME)
      // Browsers only hear of an edit if it changes a script.
      if (!production && compiler.watchMode) for (const name of shown.keys()) await add(`${app}${SHOWN}${name}`, name)
    })

    compiler.hooks.compilation.tap(NAME, (compilation) => {
      if (compilation.compiler !== compiler) return
      const files = () => [...(compilation.entrypoints.get(NAME)?.getFiles() ?? [])].filter((file) => /\.m?js$/.test(file))
      const publicPaths = new Map<string, string>()

      async function finish(html: string, name: string, settings: HtmlOptions, publicPath: string) {
        if (!/<bloddie-player\b/.test(html)) return html
        const page = pageOf(compilation, html, settings, publicPath)
        let [marked = ''] = await mark([html], page, all)
        if (await lacksElement(compilation, marked, settings)) {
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
          const publicPath = typeof path === 'string' && path !== 'auto' ? path : slashes(relative(dirname(made), '')).replace(/(.)$/, '$1/')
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

    compiler.hooks.done.tap(NAME, (stats) => {
      const once = !compiler.watchMode
      const lines = all.report(once ? 'end' : 'build')
      if (lines.length) say(['Animations:', ...lines].join('\n  '))
      if (once && !stats.hasErrors()) all.saveAtEnd()
    })
  }
}
export default BloddiePlugin
