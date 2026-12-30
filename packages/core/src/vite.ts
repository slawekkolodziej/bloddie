/** `import hero from './hero.json?bloddie'` in Vite, and the files of the player: for the plugin, and for Astro. */
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { keep } from './disk.ts'
import { basename, dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin, ResolvedConfig, Rolldown, ViteDevServer } from 'vite'
import { QUERY } from './attributes.ts'
import type { Choices } from './choice.ts'
import type { BuiltAnimation } from './markup.ts'
import { FULL, lend, lends, RIV_FULL, rivRuntime, runtime } from './compiled.ts'
import { filmUrl, linkedUrl, imported, styledFor } from './pages.ts'
import { autoImport, bringsEngine, codeOf, compiledImport, follow, slashes, type Auto } from './scripts.ts'
import type { Backend } from './elements.ts'

export interface Imports {
  choices: Choices
  /** What stands for `bloddie/element`. */
  element: string
  /** Where the player is. */
  player: string
  /** In development, compiled imports get the engine, too. In a build, imports that do not say what plays them bring nothing: finished pages do. */
  plain?: boolean
  /** Hears of each import, and may add code after what it exports as `it`. */
  heard?(path: string, query: string, server: boolean): string
}

const STYLE = /\.(css|s[ac]ss|less|styl|stylus|pcss|postcss)(\?|$)|[?&]type=style\b/

/** Whether what a module says is not about the animations of a page. */
export const isOurs = (id: string, folders: string[]) => folders.some((folder) => slashes(id).startsWith(slashes(folder))) || QUERY.test(id) || STYLE.test(id)

/** Starts the player for compiled imports. In development the backend follows. */
export const APP = 'virtual:bloddie/app'
/** Lets a script control imports that CSS moves. */
const CSS_APP = 'virtual:bloddie/css'
/** Starts what plays imports that do not say it. */
export const AUTO = '/@bloddie-auto'
/** The same for .riv files. */
export const RIV_APP = 'virtual:bloddie/riv'
const NOTHING = '\0bloddie:nothing'
/** What stands for `bloddie/element` in a page, where only a URL can. */
export const ELEMENT = '/@bloddie-element'
/** In development: how a page says that it brings the engine. What it shares with others, which may have compiled files, plays with that. */
export const OWN_ENGINE = { tag: 'meta', attrs: { name: 'bloddie-player', content: 'engine' }, injectTo: 'head' } as const
/** How the development server serves a file from anywhere. */
export const served = (path: string) => `@fs${path[0] === '/' ? '' : '/'}${path}`

export function serveScore(config: ResolvedConfig, data: Uint8Array) {
  const file = join(config.cacheDir, 'bloddie', createHash('sha256').update(data).digest('hex') + '.score')
  keep(file, data)
  return config.base + served(slashes(file))
}
/** Stand for URLs until all modules are known. */
const LATE = { workerUrl: 'bloddie:late:worker', wasmUrl: 'bloddie:late:wasm' }
const LATE_FILMS = 'bloddie:late:films'
const LATE_SHEETS = '__bloddieSheets__'
/** Code for the two `wasmUrl` above, where a page gets its players as the base and patches. */
const [LEVELS, LEVELS_RIV] = ['levels', 'levelsRiv']
const LATE_RIV = { workerUrl: 'bloddie:late:rivworker', wasmUrl: 'bloddie:late:rivwasm' }

/** The file that starts the player, if the bundler has made one of it alone. */
export const appIn = (bundle: Rolldown.OutputBundle, app = APP) =>
  Object.values(bundle).find((it) => it.type === 'chunk' && it.moduleIds.includes(`\0${app}`) && it.moduleIds.every((id) => id[0] === '\0' || (app === APP ? /\/compiled\/(page|films)(-acts)?(-sound)?\.js$/ : /\/riv\/page\.js$/).test(id)))?.fileName

/** Reads a module as soon as it is there. Else its imports are missing if it is just being loaded, and with Rollup always. */
export async function read(context: Pick<Rolldown.PluginContext, 'load'>, id: string) {
  const { code, importedIds, dynamicallyImportedIds } = await context.load({ id, resolveDependencies: true })
  return { code, imports: [...importedIds, ...dynamicallyImportedIds] }
}

/** For `follow`, in a build whose modules are all there. */
export function graph(context: Pick<Rolldown.PluginContext, 'getModuleInfo'>, root: string, folders: string[], auto = false) {
  return {
    auto,
    at: (id: string) => id,
    isOurs: (id: string) => isOurs(id, folders),
    name: (path: string) => nameOf(root, path),
    async read(id: string) {
      const it = context.getModuleInfo(id)
      return { code: it?.code, imports: [...(it?.importedIds ?? []), ...(it?.dynamicallyImportedIds ?? [])] }
    },
  }
}

export function imports({ choices, element, player, plain, heard }: Imports): Plugin {
  let config: ResolvedConfig
  /** What stands in for `LATE`, for each bundle that is made. */
  const late = new WeakMap<object, Record<string, string>>()
  /** Where the build for browsers starts. */
  let entries: string[] = []
  let deciding: Promise<boolean | undefined> | undefined
  const folders = [dirname(element) + '/', player]
  /** In development: what the scripts of a page import by themselves to get the engine. */
  const asked = `${element}?own`
  const strays = join(dirname(element), 'strays.js')
  /** Astro also has one for a moment before it builds. */
  let developing: ViteDevServer | undefined

  /** Decides what plays imports that do not say it, once all other modules are read. None of them waits for this. */
  const decide = (context: Rolldown.PluginContext) =>
    (deciding ??= (async () => {
      const found = await Promise.all(entries.map(async (entry) => (await context.resolve(entry, undefined, { isEntry: true }))?.id ?? []))
      const starts = new Set([...found.flat(), ...[...context.getModuleIds()].filter((id) => context.getModuleInfo(id)?.isEntry)])
      // Whoever has an error in it says so.
      const load = (id: string) => read(context, id).catch(() => ({ code: '', imports: [] }))
      const saids = await Promise.all([...starts].map((id) => follow([id], { ...graph(context, config.root, folders, choices.auto.free), read: load })))
      const compiled = await choices.auto.decide(saids)
      if (compiled) for (const { path, colors } of choices.auto.films()) choices.share(path, choices.render as Backend, colors, true)
      return compiled
    })())

  /** In development all imports have the engine until one asks for a compiled file. Then these get them, too, and pages that have the engine by now start again. */
  function mix() {
    if (choices.auto.mixed) return
    choices.auto.mixed = true
    for (const { moduleGraph, hot } of Object.values(developing?.environments ?? {})) {
      const known = [...moduleGraph.idToModuleMap.values()].filter(({ id, transformResult }) => transformResult && autoImport(id ?? ''))
      known.forEach((module) => moduleGraph.invalidateModule(module))
      if (known.length) hot.send({ type: 'full-reload' })
    }
  }

  return {
    name: 'bloddie',
    enforce: 'pre',

    configureServer(started) {
      developing = started
      choices.auto.mix = mix
    },

    buildStart({ input }) {
      if (config.command === 'serve' || this.environment?.config.consumer === 'server') return
      entries = Array.isArray(input) ? input : Object.values(input)
      deciding = undefined
      choices.auto.start()
    },

    // The last to say so, and before Vite copies its settings for the bundle of the worker.
    config: {
      order: 'post',
      handler({ build: { assetsInlineLimit: usual = 4096 } = {} }) {
        // Inlined, the rarely needed parts of the worker would always be downloaded, a third larger.
        const assetsInlineLimit = (path: string, content: Buffer) =>
          path.startsWith(player) || path.startsWith(dirname(element)) ? false : typeof usual === 'function' ? usual(path, content) : content.length < usual
        return { build: { assetsInlineLimit }, optimizeDeps: { exclude: ['bloddie'] } }
      },
    },

    configResolved: (resolved) => void (config = resolved),

    async resolveId(id, importer) {
      // Each import brings its player, so the components of the package must not bring the engine to all of them.
      if (id === './engine.js' && importer?.startsWith(player)) return NOTHING
      // In modules that are not called .json, Vite resolves what is written for browsers.
      const plain = id.replace(/^(\0|.*\/@id\/__x00__)/, '')
      if ([APP, RIV_APP, CSS_APP].some((it) => plain.startsWith(it))) return `\0${plain}`
      if (id === ELEMENT) return element
      if (id === 'bloddie/element') return config.command === 'serve' && importer && !isOurs(importer, folders) ? asked : element
      if (id.replace('\0', '') === AUTO) return `\0${AUTO}`
      if (!QUERY.test(id)) return
      const [path, query] = id.split('?')
      const found = await this.resolve(path!, importer, { skipSelf: true })
      // Before version 8, `moduleType` says nothing to Vite, and it would read the code as JSON unless somebody wants it raw.
      return found && `${found.id}?${query}${'rolldownVersion' in this.meta || /&raw$/.test(query!) ? '' : '&raw'}`
    },

    async load(id) {
      if (id === NOTHING) return ''
      const build = config.command === 'build'
      const server = this.environment?.config.consumer === 'server'
      // Vite does not look for imports in modules that are called .json, so in development browsers get these as they are.
      const at = (path: string) => JSON.stringify(build || server ? path : `${config.base}${path[0] === '\0' ? `@id/__x00__${path.slice(1)}` : served(path)}`)
      if (id === `\0${AUTO}`) return `import ${JSON.stringify((await decide(this)) ? APP : choices.auto.styled() ? CSS_APP : element)}`
      if (id === `\0${CSS_APP}`) return `import { start } from ${JSON.stringify(runtime('').css)}\nstart(${LATE_SHEETS})`
      const riv = id === `\0${RIV_APP}`
      if (riv || id.startsWith(`\0${APP}`)) {
        const backend = (id.split('?')[1] ?? 'raster') as Backend
        const films = !riv && build && (plain ? choices.auto.free : await decide(this))
        if (!riv && choices.auto.linked) return `import { start } from ${at(element)}\nstart(${JSON.stringify(LATE_FILMS)})`
        const requested = [...choices.shared.values()].filter(({ path, colors }) => colors.sound || path.endsWith('.lottie'))
        // A server can receive another import later. In a build an option on a silent file costs nothing.
        const made = build && !riv ? await Promise.all(requested.map(({ path, colors, free }) => free ? choices.open(path, colors) : choices.compile(path, colors))) : []
        const selected = [...made, ...choices.auto.films()]
        const sound = !build || selected.some(({ film }) => film?.score)
        const acting = !build || selected.some(({ film }) => film?.facts.acted)
        const files = riv ? rivRuntime(RIV_FULL, !build || choices.rivSound()) : runtime(acting ? FULL.raster + '-acts' : FULL[backend], sound)
        if (films && 'films' in files) files.page = files.films
        const assets = [files.wasm, ...files.helpers]
        const urls = build ? `start(${JSON.stringify(riv ? LATE_RIV : LATE)}${films ? `, ${JSON.stringify(LATE_FILMS)}` : ''})` : `import workerUrl from ${JSON.stringify(files.worker + '?url')}\n${assets.map((path, i) => `import url${i} from ${JSON.stringify(path + '?url')}`).join('\n')}\nstart({ workerUrl, wasmUrl: [${assets.map((_, i) => `url${i}`)}].join('#') })`
        return `import { start } from ${JSON.stringify(files.page)}\n${urls}`
      }
      if (id === asked) return `import { own } from ${JSON.stringify(slashes(strays))}\nexport * from ${JSON.stringify(element)}\nown()`
      if (!QUERY.test(id)) return
      if (!build && compiledImport(id)) mix()
      const register = !build && !server && autoImport(id) ? [`import { imported } from ${at(slashes(strays))}\n`, `\nimported(it.src${plain ? ', true' : ''})`] : ['', '']
      const either = choices.auto.mixed && choices.auto.free && !!autoImport(id)
      if (either) id += `&render=${choices.render}`
      const [path, query] = id.split('?') as [string, string]
      this.addWatchFile(path)
      const put = (name: string, source: Uint8Array | string) => `__VITE_ASSET__${this.emitFile({ type: 'asset', name, source })}__`
      const { all, backend, auto, riv: own } = await imported(path, query, choices, build ? put : undefined, plain && !build, build ? undefined : (data) => serveScore(config, data))
      // The development server serves the file itself.
      const src = build || all.src || all.elements || backend || own ? '' : `import src from ${at(`${path}?url`)}\n`
      const style = all.still ? `import ${at(join(dirname(element), 'still.css'))}\n` : ''
      const start = server ? '' : own ? `import ${at(`\0${RIV_APP}`)}\n` : backend ? `import ${at(`\0${APP}${build ? '' : `?${backend}`}`)}\n` : auto && build ? (plain ? '' : `import ${at(`\0${AUTO}`)}\n`) : compiledImport(id) || bringsEngine(id) ? `import ${at(element)}\n` : ''
      if (either && !server) {
        const own = `const own = document.querySelector('meta[name=bloddie-player]')\nawait (own ? import(${at(element)}) : import(${at(`\0${APP}?${backend}`)}))\n`
        return { code: `import src from ${at(`${path}?url`)}\n${style}${register[0]}${own}const it = { ...${JSON.stringify(all)}, ...(own && { src }) }${register[1]}\nexport default it`, moduleType: 'js' as const }
      }
      return { code: `${src}${style}${register[0]}${start}const it = { ...${JSON.stringify(all)}${src && ', src'} }\n${heard?.(path, query, server) ?? ''}${register[1]}\nexport default it`, moduleType: 'js' as const }
    },

    // Now all imports are known, and the names of the chunks are not made yet.
    async renderStart() {
      const ids = [...this.getModuleIds()]
      if (this.environment?.config.consumer === 'server') {
        // In one process with the browser's side, that hears what pages say about their animations.
        for (const id of ids) if (!isOurs(id, folders) && !id.includes('/node_modules/')) choices.loose.add(this.getModuleInfo(id)?.code ?? '')
        return
      }
      const code: string[] = []
      const auto: Auto[] = []
      for (const id of ids) {
        if (!this.getModuleInfo(id)?.isEntry) continue
        const said = choices.auto.settled(await follow([id], graph(this, config.root, folders, choices.auto.free)))
        // Left over where only finished pages can tell.
        auto.push(...said.auto)
        code.push(codeOf(said))
      }
      // Some plugins bring modules in ways that nobody can follow.
      for (const id of ids) {
        const it = this.getModuleInfo(id)?.importers.length ? autoImport(id) : undefined
        if (!it || !choices.auto.lacks(it)) continue
        if (choices.auto.styled() && (await choices.auto.join([it]))) continue
        if (choices.auto.styled() || (!choices.auto.linked && !(await choices.auto.compiled([{ ...it, who: '' }])).length)) this.error(`The build found ${choices.name(it.path)} after choosing a player. Import it from an entry of your app, or add \`import 'bloddie/element'\` there.`)
        auto.push({ ...it, who: '' })
      }
      const more = ids.includes(`\0${APP}`) ? await choices.auto.compiled(auto) : []
      for (const { path, colors } of more) choices.share(path, choices.render as Backend, colors, true)
      const put = (name: string, source: Uint8Array | string) => `__VITE_ASSET__${this.emitFile({ type: 'asset', name, source })}__`
      if (ids.includes(`\0${CSS_APP}`)) late.set(this.environment ?? config, { [LATE_SHEETS]: JSON.stringify(await styledFor(choices, put)) })
      const rivBuild = ids.includes(`\0${RIV_APP}`) ? await choices.settleRiv() : undefined
      let rivMain = '', rivExtra = ''
      const extraFor = (paths: string[]) => paths.map((path) => '#' + put(basename(path), readFileSync(path))).join('')
      if (rivBuild) {
        const { worker, wasm, helpers } = rivRuntime(rivBuild, choices.rivSound())
        rivMain = put(basename(wasm), readFileSync(wasm))
        rivExtra = extraFor(helpers)
        late.set(this.environment ?? config, { ...late.get(this.environment ?? config), [LATE_RIV.workerUrl]: put(basename(worker), readFileSync(worker)), [LATE_RIV.wasmUrl]: rivMain + rivExtra })
      }
      if (!choices.shared.size) return
      const { backend, build, sound } = await choices.settle(code.join('\n')).catch((error: Error) => this.error(error.message))
      if (!ids.includes(`\0${APP}`)) return
      const { worker, wasm, helpers } = runtime(build, sound || choices.auto.films().some(({ film }) => film.score))
      // The first of the two is there already, under the name that its import has.
      const films = await Promise.all([...choices.auto.films(), ...more].map(async ({ path, film, loud, colors }) => {
        const original = put(basename(path), (await choices.live(path, loud, colors.machine)).data)
        const url = filmUrl(basename(path, extname(path)), film, put)
        return [original, choices.auto.linked ? linkedUrl(url, film) : url]
      }))
      if (choices.auto.linked) {
        late.set(this.environment ?? config, { ...late.get(this.environment ?? config), [LATE_FILMS]: films.flat().join('|') })
        return
      }
      const main = put(`${build}.wasm`, readFileSync(wasm))
      const extra = extraFor(helpers)
      late.set(this.environment ?? config, { ...late.get(this.environment ?? config), [LATE.workerUrl]: put(`${backend}.js`, readFileSync(worker)), [LATE.wasmUrl]: main + extra, [LATE_FILMS]: films.flat().join('|') })
      if (!lends(build, rivBuild)) return
      // With both kinds of files in the build, a page that has both makes each player of the base and a patch.
      const urls = late.get(this.environment ?? config)!
      const at = (path: string) => JSON.stringify(put(basename(path), readFileSync(path)))
      const builds = { compiled: build, riv: rivBuild! }
      urls[LEVELS] = lend('compiled', builds, JSON.stringify(main), at) + (extra ? '+' + JSON.stringify(extra) : '')
      urls[LEVELS_RIV] = lend('riv', builds, JSON.stringify(rivMain), at) + '+' + JSON.stringify(rivExtra)
    },

    renderChunk(code) {
      const urls = late.get(this.environment ?? config)
      if (!urls || !/bloddie:late:|__bloddieSheets__/.test(code)) return
      // In the place of the whole string.
      if (urls[LEVELS]) code = code.replace(/(["'])bloddie:late:(riv)?wasm\1/g, (_, _quote, riv) => urls[riv ? LEVELS_RIV : LEVELS]!)
      return { code: code.replace(/bloddie:late:\w+|__bloddieSheets__/g, (it) => urls[it]!), map: null }
    },
  }
}

/** The name of a file in messages. */
const nameOf = (root: string, path: string) => (path.startsWith(root) ? path.slice(root.length).replace(/^\//, '') : path)

/** The folder of the player, as Node sees it. Vite has slashes in all paths. */
export const playerFolder = () => fileURLToPath(new URL('.', import.meta.resolve('bloddie')))
