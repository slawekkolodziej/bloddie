/** The plugin for esbuild and for Bun, whose plugins are nearly the same: `import hero from './hero.json?bloddie'`. Pages, which only Bun has, are in pages.ts. */
import { readFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { QUERY } from '../../core/src/attributes.ts'
import { choices, type BloddieOptions, type Choices } from '../../core/src/choice.ts'
import { FULL, RIV_FULL, rivRuntime, runtime } from '../../core/src/compiled.ts'
import { imported } from '../../core/src/pages.ts'
import { bringsEngine, codeOf, compiledImport, conflict, slashes } from '../../core/src/scripts.ts'
import { inject } from '../../core/src/styles.ts'
import { isOurs, playerFolder } from '../../core/src/vite.ts'
import { files, pointed, type Files } from './files.ts'
import { hostOf, type Build, type Host, type Load, type Loaded, type Plugin } from './host.ts'
import { scan, type App } from './scan.ts'
import { stands } from './stands.ts'

/** What stands for `bloddie/element`, and what starts the players for compiled files and for .riv files. */
export const ELEMENT = 'bloddie:element'
export const APP = 'bloddie:app'
export const RIV_APP = 'bloddie:riv'
const NAME = 'bloddie'
const element = fileURLToPath(new URL('../dist/element.js', import.meta.url))
const own = dirname(element) + sep
/** Stands for a URL until it is code. */
const MARK = 'bloddie:url:'

export interface Shared {
  host: Host
  files: Files
  choices: Choices
  /** Tells what became of the animations since the last time. */
  report(): void
}
export interface Pages {
  /** Before the player is chosen: looks at the pages of an app, and tells what their scripts say. */
  look(app: App): Promise<string[]>
  setup(build: Build, ready: () => Promise<unknown>): void
}

export function plugin(options: BloddieOptions, pagesOf?: (shared: Shared) => Pages): Plugin {
  const setup = (build: Build) => {
    const host = hostOf(build)
    const { root, serves } = host
    const player = playerFolder()
    const say = (text: string) => void (host.quiet || console.log(text))
    const all = choices(options, () => ({ root, cache: join(root, 'node_modules/.cache/bloddie'), call: NAME, warn: (text) => host.quiet || console.warn(`${NAME}: ${text}`), say }))
    const out = files(player)
    const standing = stands()
    let builds = 0
    const report = () => {
      const lines = all.report(builds > 1 || serves ? 'build' : 'end')
      if (lines.length) say(['Animations:', ...lines].join('\n  '))
      if (!serves) all.saveAtEnd()
    }
    const pages = pagesOf?.({ host, files: out, choices: all, report })
    const ours = (id: string) => isOurs(id, [own, player])

    /** Finds animations, and says no more about them. */
    const resolves = (build: Build) =>
      build.onResolve({ filter: QUERY }, async (args) => {
        const at = args.path.indexOf('?')
        const found = await hostOf(build).find(args, args.path.slice(0, at))
        if (found && serves) return { path: standing.for(found.path + args.path.slice(at)) }
        // An absolute path would be in the code, which then is another one on every machine.
        return found && (found.errors?.length ? { path: '', errors: found.errors } : { path: slashes(relative(root, found.path)) + args.path.slice(at), namespace: NAME })
      })

    /** Reads the app once for each build, and chooses the players that its compiled files share, and its .riv files. */
    async function choose() {
      all.shared.clear()
      all.rivs.clear()
      const app = await scan(host, resolves, ours).catch(() => undefined)
      // If its code is broken, the build itself has more to say about that.
      if (!app) return full
      const { entries } = app
      const code = (await pages?.look(app)) ?? []
      const server = host.isServer('server')
      for (const entry of entries) {
        if (app.pages.has(resolve(root, entry))) continue
        const said = await app.said([entry])
        if (server) {
          // What makes pages hears what they say about their animations.
          all.loose.add(codeOf(said))
          continue
        }
        const problem = conflict(said)
        if (problem) throw new Error(problem)
        for (const { path, backend, colors } of said.compiled) all.share(path, backend, colors, true)
        said.rivs.forEach(all.shareRiv)
        code.push(codeOf(said))
      }
      return { compiled: all.shared.size ? (await all.settle(code.join('\n'))).build : full.compiled, riv: all.rivs.size ? await all.settleRiv() : full.riv }
    }
    const full = { compiled: FULL.raster, riv: RIV_FULL }
    let chosen: Promise<typeof full> | undefined
    const ready = () => (chosen ??= serves ? all.settleRiv(true).then(() => full) : choose())

    build.onStart(async () => {
      builds++
      chosen = undefined
      // Bun has no other build while it loads modules. Who needs the answer hears what went wrong.
      if (host.bun) await ready().catch(() => {})
    })

    /** For code in a browser: where a file is, by what an import of it gives. A path of the project's own is for the page. */
    const base = host.modules && !host.publicPath && !serves ? 'import.meta.url' : 'document.baseURI'
    const start = ({ page, worker, wasm }: ReturnType<typeof runtime>) => {
      return `import { start } from ${JSON.stringify(page)}\nimport a from ${JSON.stringify(out.addFile(worker))}\nimport b from ${JSON.stringify(out.addFile(wasm))}\nstart({ workerUrl: new URL(a, ${base}).href, wasmUrl: new URL(b, ${base}).href })`
    }

    resolves(build)
    out.setup(build)
    build.onResolve({ filter: /^bloddie\/element$/ }, () => ({ path: element }))
    // In a page, the server of Bun before 1.5 only finds modules that are called as the page calls them.
    build.onResolve({ filter: /^bloddie:(app|riv|element)$/ }, ({ path }) => ({ path: path.slice(NAME.length + 1), namespace: NAME }))
    // Each import brings its player, so the components of the package must not bring the engine to all of them.
    build.onResolve({ filter: /^\.\/engine\.js$/ }, ({ importer }) => (importer.startsWith(player) ? { path: 'nothing', namespace: NAME } : undefined))

    build.onLoad({ filter: /./, namespace: NAME }, async ({ path, side }) => {
      if (path === 'nothing') return { contents: '', loader: 'js' }
      if (path === 'element') return { contents: `import ${JSON.stringify(element)}`, loader: 'js', resolveDir: root }
      const starts = (files: ReturnType<typeof runtime>): Loaded => ({ contents: start(files), loader: 'js', resolveDir: root })
      const code = path === 'app' ? ready().then((it) => starts(runtime(it.compiled))) : path === 'riv' ? ready().then((it) => starts(rivRuntime(it.riv))) : animation(path, side)
      return code.catch(host.fail)
    })
    if (serves) build.onLoad({ filter: /[\\/]bloddie-\w+[\\/]\d+[\\/][^\\/]+\.js$/ }, async ({ path, side }) => (standing.of(path) ? animation(standing.of(path)!, side) : undefined))
    async function animation(id: string, side: Load['side']): Promise<Loaded> {
      const [name, query] = id.split('?') as [string, string]
      const path = resolve(root, name)
      const server = host.isServer(side)
      const used: string[] = []
      const put = (name: string, data: Uint8Array | string) => `${MARK}${used.push(out.add(name, data)) - 1};`
      const { all: it, backend, riv } = await imported(path, query, all, put, serves)
      if (serves) setTimeout(report, 200)
      const urls = used.map((id, i) => `import file${i} from ${JSON.stringify(id)}\nconst url${i} = ${server || base !== 'import.meta.url' ? `file${i}` : `new URL(file${i}, ${base}).href`}\n`)
      const brings = server ? undefined : riv ? RIV_APP : backend ? APP : bringsEngine(`${path}?${query}`) || compiledImport(`${path}?${query}`) ? ELEMENT : undefined
      const code = JSON.stringify(it).replace(/bloddie:url:(\d+);/g, '"+url$1+"')
      return { contents: `${brings ? `import ${JSON.stringify(brings)}\n` : ''}${urls.join('')}${it.still && !server ? `${inject}\n` : ''}export default ${code}`, loader: 'js', watchFiles: [path], resolveDir: root }
    }

    build.onLoad({ filter: /[\\/]dist[\\/](index|riv|optimized|plugins[\\/](compiled|riv)[\\/]page)\.js$/ }, ({ path }) => {
      const contents = ['index', 'riv', 'optimized'].some((name) => path === `${player}${name}.js`) ? out.whole(path, base) : [runtime('').page, rivRuntime('').page].includes(slashes(path)) ? pointed(readFileSync(path, 'utf8')) : undefined
      return contents === undefined ? undefined : { contents, loader: 'js', resolveDir: dirname(path) }
    })

    pages?.setup(build, ready)
    build.onEnd(({ errors, success }) => {
      if (!errors?.length && success !== false) report()
    })
  }
  return { name: NAME, setup }
}
