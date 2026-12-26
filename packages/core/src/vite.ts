/** `import hero from './hero.json?bloddie'` in Vite, and the files of the player: for the plugin, and for Astro. */
import { readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin, ResolvedConfig, Rolldown } from 'vite'
import { QUERY } from './attributes.ts'
import type { Choices } from './choice.ts'
import type { BuiltAnimation } from './markup.ts'
import { FULL, RIV_FULL, rivRuntime, runtime } from './compiled.ts'
import { imported } from './pages.ts'
import { bringsEngine, codeOf, compiledImport, conflict, follow, slashes } from './scripts.ts'
import type { Backend } from './elements.ts'

export interface Imports {
  choices: Choices
  /** What stands for `bloddie/element`. */
  element: string
  /** Where the player is. */
  player: string
  /** In development, compiled imports get the engine, too. */
  plain?: boolean
  /** Hears of each import, and may add code after what it exports as `it`. */
  heard?(path: string, query: string, server: boolean): string
}

const STYLE = /\.(css|s[ac]ss|less|styl|stylus|pcss|postcss)(\?|$)|[?&]type=style\b/

/** Whether what a module says is not about the animations of a page. */
export const isOurs = (id: string, folders: string[]) => folders.some((folder) => slashes(id).startsWith(slashes(folder))) || QUERY.test(id) || STYLE.test(id)

/** Starts the player for compiled imports. In development the backend follows. */
export const APP = 'virtual:bloddie/app'
/** The same for .riv files. */
export const RIV_APP = 'virtual:bloddie/riv'
const NOTHING = '\0bloddie:nothing'
/** What stands for `bloddie/element` in a page, where only a URL can. */
export const ELEMENT = '/@bloddie-element'
/** How the development server serves a file from anywhere. */
export const served = (path: string) => `@fs${path[0] === '/' ? '' : '/'}${path}`
/** Stand for URLs until all modules are known. */
const LATE = { workerUrl: 'bloddie:late:worker', wasmUrl: 'bloddie:late:wasm' }
const LATE_RIV = { workerUrl: 'bloddie:late:rivworker', wasmUrl: 'bloddie:late:rivwasm' }

/** The file that starts the player, if the bundler has made one of it alone. */
export const appIn = (bundle: Rolldown.OutputBundle, app = APP) =>
  Object.values(bundle).find((it) => it.type === 'chunk' && it.moduleIds.includes(`\0${app}`) && it.moduleIds.every((id) => id[0] === '\0' || id.endsWith(app === APP ? '/compiled/page.js' : '/riv/page.js')))?.fileName

/** For `follow`, in a build whose modules are all there. */
export function graph(context: Pick<Rolldown.PluginContext, 'getModuleInfo'>, root: string, folders: string[]) {
  return {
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
  return {
    name: 'bloddie',
    enforce: 'pre',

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
      if ([APP, RIV_APP].some((it) => plain.startsWith(it))) return `\0${plain}`
      if (id === 'bloddie/element' || id === ELEMENT) return element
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
      const riv = id === `\0${RIV_APP}`
      if (riv || id.startsWith(`\0${APP}`)) {
        const backend = (id.split('?')[1] ?? 'raster') as Backend
        const files = riv ? rivRuntime(RIV_FULL) : runtime(FULL[backend])
        const urls = build ? `start(${JSON.stringify(riv ? LATE_RIV : LATE)})` : `import workerUrl from ${JSON.stringify(files.worker + '?url')}\nimport wasmUrl from ${JSON.stringify(files.wasm + '?url')}\nstart({ workerUrl, wasmUrl })`
        return `import { start } from ${JSON.stringify(files.page)}\n${urls}`
      }
      if (!QUERY.test(id)) return
      const [path, query] = id.split('?') as [string, string]
      this.addWatchFile(path)
      const put = (name: string, source: Uint8Array | string) => `__VITE_ASSET__${this.emitFile({ type: 'asset', name, source })}__`
      const { all, backend, riv: own } = await imported(path, query, choices, build ? put : undefined, plain && !build)
      // The development server serves the file itself.
      const src = build || all.elements || backend || own ? '' : `import src from ${at(`${path}?url`)}\n`
      const style = all.still ? `import ${at(join(dirname(element), 'still.css'))}\n` : ''
      const start = server ? '' : own ? `import ${at(`\0${RIV_APP}`)}\n` : backend ? `import ${at(`\0${APP}${build ? '' : `?${backend}`}`)}\n` : compiledImport(id) || bringsEngine(id) ? `import ${at(element)}\n` : ''
      return { code: `${src}${style}${start}const it = { ...${JSON.stringify(all)}${src && ', src'} }\n${heard?.(path, query, server) ?? ''}\nexport default it`, moduleType: 'js' as const }
    },

    // Now all imports are known, and the names of the chunks are not made yet.
    async renderStart() {
      const ids = [...this.getModuleIds()]
      const folders = [dirname(element) + '/', player]
      if (this.environment?.config.consumer === 'server') {
        // In one process with the browser's side, that hears what pages say about their animations.
        for (const id of ids) if (!isOurs(id, folders) && !id.includes('/node_modules/')) choices.loose.add(this.getModuleInfo(id)?.code ?? '')
        return
      }
      const code: string[] = []
      for (const id of ids) {
        if (!this.getModuleInfo(id)?.isEntry) continue
        const said = await follow([id], graph(this, config.root, folders))
        const problem = conflict(said)
        if (problem) this.error(problem)
        code.push(codeOf(said))
      }
      const put = (name: string, path: string) => `__VITE_ASSET__${this.emitFile({ type: 'asset', name, source: readFileSync(path) })}__`
      if (ids.includes(`\0${RIV_APP}`)) {
        const { worker, wasm } = rivRuntime(await choices.settleRiv())
        late.set(this.environment ?? config, { [LATE_RIV.workerUrl]: put(basename(worker), worker), [LATE_RIV.wasmUrl]: put(basename(wasm), wasm) })
      }
      if (!choices.shared.size) return
      const { backend, build } = await choices.settle(code.join('\n')).catch((error: Error) => this.error(error.message))
      if (!ids.includes(`\0${APP}`)) return
      const { worker, wasm } = runtime(build)
      late.set(this.environment ?? config, { ...late.get(this.environment ?? config), [LATE.workerUrl]: put(`${backend}.js`, worker), [LATE.wasmUrl]: put(`${build}.wasm`, wasm) })
    },

    renderChunk(code) {
      const urls = late.get(this.environment ?? config)
      if (!urls || !code.includes('bloddie:late:')) return
      return { code: code.replace(/bloddie:late:\w+/g, (it) => urls[it]!), map: null }
    },
  }
}

/** The name of a file in messages. */
const nameOf = (root: string, path: string) => (path.startsWith(root) ? path.slice(root.length).replace(/^\//, '') : path)

/** The folder of the player, as Node sees it. Vite has slashes in all paths. */
export const playerFolder = () => fileURLToPath(new URL('.', import.meta.resolve('bloddie')))
