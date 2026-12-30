/** The plugin for esbuild and for Bun, whose plugins are nearly the same: `import hero from './hero.json?bloddie'`. Pages, which only Bun has, are in pages.ts. */
import { readFileSync } from 'node:fs'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { QUERY } from '../../core/src/attributes.ts'
import { choices, type BloddieOptions, type Choices } from '../../core/src/choice.ts'
import { FULL, lend, lends, RIV_FULL, rivRuntime, runtime } from '../../core/src/compiled.ts'
import { imported, linkedUrl, styledFor } from '../../core/src/pages.ts'
import { autoImport, bringsEngine, codeOf, compiledImport, slashes, type Said } from '../../core/src/scripts.ts'
import { inject } from '../../core/src/styles.ts'
import { isOurs, playerFolder } from '../../core/src/vite.ts'
import { files, pointed, type Files } from './files.ts'
import { hostOf, type Build, type Host, type Load, type Loaded, type Plugin } from './host.ts'
import { scan, type App } from './scan.ts'
import { stands } from './stands.ts'

/** What stands for `bloddie/element`, and what starts the players for compiled files, for .riv files, and for imports that do not say what plays them. */
export const ELEMENT = 'bloddie:element'
export const APP = 'bloddie:app'
export const RIV_APP = 'bloddie:riv'
const AUTO = 'bloddie:auto'
/** Lets a script control imports that CSS moves. */
const CSS_APP = 'bloddie:css'
const NAME = 'bloddie'
const element = fileURLToPath(new URL('../dist/element.js', import.meta.url))
const own = dirname(element) + sep
/** See packages/core/src/strays.ts. */
const strays = JSON.stringify(join(own, 'strays.js'))
/** Stands for a URL until it is code. */
const MARK = 'bloddie:url:'

export interface Shared {
  host: Host
  files: Files
  choices: Choices
  /** Tells what became of the animations since the last time. */
  report(): void
}
export interface Site {
  /** What the scripts of a page say. */
  said: Said
  /** Hears what its tags need, for `decide`. */
  ask(): Promise<unknown>
  /** Marks its tags, once it is decided what plays the imports. Gives all code of the page. */
  mark(said: Said): Promise<string>
}
export interface Pages {
  /** The pages of an app, before the player is chosen. */
  look(app: App): Promise<Site[]>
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
      all.auto.start()
      const app = await scan(host, resolves, ours, all.auto.free).catch(() => undefined)
      // If its code is broken, the build itself has more to say about that.
      if (!app) return full
      const sites = (await pages?.look(app)) ?? []
      let entries = await Promise.all(app.entries.filter((entry) => !app.pages.has(resolve(root, entry))).map((entry) => app.said([entry])))
      if (host.isServer('server')) {
        // What makes pages hears what they say about their animations.
        for (const said of entries) all.loose.add(codeOf(said))
        entries = []
      }
      const saids = [...sites.map(({ said }) => said), ...entries]
      if (saids.some(({ auto }) => auto.length)) for (const { ask } of sites) await ask()
      await all.auto.decide(saids)
      all.shared.clear()
      all.rivs.clear()
      const code: string[] = []
      for (const [i, said] of saids.map(all.auto.settled).entries()) {
        for (const { path, backend, colors } of said.compiled) all.share(path, backend, colors, true)
        said.rivs.forEach(all.shareRiv)
        code.push(sites[i] ? await sites[i].mark(said) : codeOf(said))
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
    const start = (page: string, files: string[], call: string) => `import { start } from ${JSON.stringify(page)}\n${files.map((id, i) => `import file${i} from ${JSON.stringify(id)}\n`).join('')}const [workerUrl, wasmUrl, ...films] = [${files.map((_, i) => `file${i}`)}].map((it) => new URL(it, ${base}).href)\nstart(${call})`
    async function app(kind: 'compiled' | 'riv', builds: typeof full, films: ReturnType<Choices['auto']['films']> = []): Promise<Loaded> {
      const sound = serves || !!all.app()?.sound || films.some(({ film }) => film.score)
      const files = runtime(serves ? FULL.raster + '-acts' : builds.compiled, sound)
      const { page, worker, wasm } = kind === 'riv' ? rivRuntime(builds.riv, serves || all.rivSound()) : files
      const known = await Promise.all(films.map(async ({ path, film, loud, colors }) => [out.add(basename(path), (await all.live(path, loud, colors.machine)).data), out.add(`${basename(path, extname(path))}.bin`, film.data)]))
      const scores = films.flatMap(({ path, film }, i) => film.score ? [{ i, id: out.add(basename(path) + '.score', film.score) }] : [])
      // With both kinds of files in the build, a page that has both makes each player of the base and a patch.
      const levels: string[] = []
      const lent = !serves && all.shared.size && all.rivs.size && lends(builds.compiled, builds.riv) ? lend(kind, builds, 'wasmUrl', (path) => `new URL(level${levels.push(out.addFile(path)) - 1}, ${base}).href`) : 'wasmUrl'
      const extra = kind === 'riv' ? '' : files.acts.map((path) => ` + '#' + new URL(level${levels.push(out.addFile(path)) - 1}, ${base}).href`).join('')
      const more = levels.map((id, i) => `import level${i} from ${JSON.stringify(id)}\n`).join('')
      const attach = scores.map(({ i, id }, j) => `import score${j} from ${JSON.stringify(id)}\nfilms[${2 * i + 1}] += '#sound=' + new URL(score${j}, ${base}).href\n`).join('')
      if (kind === 'compiled' && all.auto.linked) {
        const files = known.flat().map((id, i) => `import file${i} from ${JSON.stringify(id)}\n`).join('')
        const urls = known.flat().map((_, i) => `new URL(file${i}, ${base}).href` + (i % 2 ? ` + '${linkedUrl('', films[i >> 1]!.film)}'` : ''))
        return { contents: `import { start } from ${JSON.stringify(element)}\n${files}const films=[${urls}]\n${attach}start(films.join('|'))`, loader: 'js', resolveDir: root }
      }
      return { contents: more + start(films.length ? files.films : page, [out.addFile(worker), out.addFile(wasm), ...known.flat()], `{ workerUrl, wasmUrl: ${lent}${extra} }${films.length ? `, films.join('|')` : ''}`).replace('\nstart(', `\n${attach}start(`), loader: 'js', resolveDir: root }
    }

    resolves(build)
    out.setup(build)
    build.onResolve({ filter: /^bloddie\/element$/ }, ({ importer }) => (serves && !ours(importer) ? { path: 'own', namespace: NAME } : { path: element }))
    // In a page, the server of Bun before 1.5 only finds modules that are called as the page calls them.
    build.onResolve({ filter: /^bloddie:(app|auto|css|riv|element)$/ }, ({ path }) => ({ path: path.slice(NAME.length + 1), namespace: NAME }))
    // Each import brings its player, so the components of the package must not bring the engine to all of them.
    build.onResolve({ filter: /^\.\/engine\.js$/ }, ({ importer }) => (importer.startsWith(player) ? { path: 'nothing', namespace: NAME } : undefined))

    build.onLoad({ filter: /./, namespace: NAME }, async ({ path, side }) => {
      if (path === 'nothing') return { contents: '', loader: 'js' }
      if (path === 'element') return { contents: `import ${JSON.stringify(element)}`, loader: 'js', resolveDir: root }
      if (path === 'own') return { contents: `import { own } from ${strays}\nexport * from ${JSON.stringify(element)}\nown()`, loader: 'js', resolveDir: root }
      const code: Promise<Loaded> =
        path === 'app' ? ready().then((it) => app('compiled', it, all.auto.films()))
        : path === 'riv' ? ready().then((it) => app('riv', it))
        : path === 'auto' ? ready().then(() => ({ contents: `import ${JSON.stringify(all.auto.why() ? ELEMENT : all.auto.styled() ? CSS_APP : APP)}`, loader: 'js', resolveDir: root }))
        : path === 'css' ? ready().then(async () => {
            const { put, urls, codeFor } = putting(false)
            const code = codeFor(await styledFor(all, put))
            return { contents: `import { start } from ${JSON.stringify(runtime('').css)}\n${urls()}start(${code})`, loader: 'js', resolveDir: root }
          })
        : animation(path, side)
      return code.catch(host.fail)
    })
    if (serves) build.onLoad({ filter: /[\\/]bloddie-\w+[\\/]\d+[\\/][^\\/]+\.js$/ }, async ({ path, side }) => (standing.of(path) ? animation(standing.of(path)!, side) : undefined))
    /** Files that code asks for. */
    function putting(server: boolean) {
      const used: string[] = []
      return {
        put: (name: string, data: Uint8Array | string) => `${MARK}${used.push(out.add(name, data)) - 1};`,
        urls: () => used.map((id, i) => `import file${i} from ${JSON.stringify(id)}\nconst url${i} = ${server || base !== 'import.meta.url' ? `file${i}` : `new URL(file${i}, ${base}).href`}\n`).join(''),
        codeFor: (all: unknown) => JSON.stringify(all).replace(/bloddie:url:(\d+);/g, '"+url$1+"'),
      }
    }
    async function animation(id: string, side: Load['side']): Promise<Loaded> {
      const [name, query] = id.split('?') as [string, string]
      const path = resolve(root, name)
      const server = host.isServer(side)
      const { put, urls, codeFor } = putting(server)
      const { all: it, backend, auto, riv } = await imported(path, query, all, put, serves)
      if (serves) setTimeout(report, 200)
      const brings = server ? undefined : riv ? RIV_APP : auto ? AUTO : backend ? APP : bringsEngine(`${path}?${query}`) || compiledImport(`${path}?${query}`) ? ELEMENT : undefined
      const code = codeFor(it)
      const watched = serves && !server && all.auto.free && process.env.NODE_ENV !== 'production' && autoImport(`${path}?${query}`)
      const gives = watched ? `import { imported } from ${strays}\nconst it = ${code}\nimported(it.src)\nexport default it` : `export default ${code}`
      return { contents: `${brings ? `import ${JSON.stringify(brings)}\n` : ''}${urls()}${it.still && !server ? `${inject}\n` : ''}${gives}`, loader: 'js', watchFiles: [path], resolveDir: root }
    }

    build.onLoad({ filter: /[\\/]dist[\\/](index|riv|optimized|plugins[\\/](compiled[\\/](page|films)|riv[\\/]page))\.js$/ }, ({ path }) => {
      const contents = ['index', 'riv', 'optimized'].some((name) => path === `${player}${name}.js`) ? out.whole(path, base) : [runtime('').page, runtime('').films, rivRuntime('').page].includes(slashes(path)) ? pointed(readFileSync(path, 'utf8')) : undefined
      return contents === undefined ? undefined : { contents, loader: 'js', resolveDir: dirname(path) }
    })

    pages?.setup(build, ready)
    build.onEnd(({ errors, success }) => {
      if (!errors?.length && success !== false) report()
    })
  }
  return { name: NAME, setup }
}
