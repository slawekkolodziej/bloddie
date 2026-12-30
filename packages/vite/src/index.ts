/**
 * The Vite plugin: `<bloddie-player src="./hero.json">` in HTML, and `import hero from './hero.json?bloddie'`, become what
 * the core makes of them, in a build and in development.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin, ResolvedConfig, Rolldown, ViteDevServer } from 'vite'
import { choices, type BloddieOptions } from '../../core/src/choice.ts'
import { writtenFor } from '../../core/src/auto.ts'
import { fill, mark, needsElement, type Page } from '../../core/src/pages.ts'
import { session } from '../../core/src/ask.ts'
import { slashes } from '../../core/src/scripts.ts'
import { APP, appIn, AUTO, ELEMENT, imports, isOurs, OWN_ENGINE, playerFolder, RIV_APP, served, serveScore } from '../../core/src/vite.ts'
import { building, loose, saidBy, serving } from './scripts.ts'

export type { BloddieOptions, CssLimits } from '../../core/src/choice.ts'
export type { BuiltAnimation } from '../../core/src/markup.ts'

const own = slashes(fileURLToPath(new URL('../dist/', import.meta.url)))

/** What our key does for each project whose server has it. */
const keys = session('keys', () => new Map<string, () => Promise<void>>())

export default function bloddie(options: BloddieOptions = {}): Plugin[] {
  const player = slashes(playerFolder())
  let config: ResolvedConfig
  let server: ViteDevServer | undefined
  let emit: Rolldown.PluginContext
  /** Files of tags in HTML, in development. */
  const shown = new Set<string>()
  const all = choices(options, () => ({ root: config.root, cache: join(config.cacheDir, 'bloddie'), call: 'bloddie', warn: (text) => config.logger.warn(text), say: (text) => config.logger.info(text) }))

  function say(error?: unknown) {
    const lines = all.report(server ? (keys.has(config.root) ? 'key' : 'build') : config.build.watch ? 'build' : 'end')
    if (lines.length) config.logger.info(['Animations:', ...lines].join('\n  '))
    if (!server && !config.build.watch && !error) all.saveAtEnd()
  }

  /** Adds one to the keys that Vite has, if it has any. It alone reads what somebody types. */
  function bind(started: ViteDevServer) {
    const { root } = config
    const usual = started.bindCLIShortcuts.bind(started)
    // A server that starts again keeps its keys without another word.
    if (keys.has(root)) keys.set(root, all.save)
    started.bindCLIShortcuts = (options) => {
      keys.set(root, all.save)
      const ours = { key: 'g', description: 'save letters of system fonts in animations', action: () => keys.get(root)!() }
      usual({ ...options, customShortcuts: [...(options?.customShortcuts ?? []).filter(({ key }) => key !== ours.key), ours] })
    }
  }

  function pageOf(html: string, filename: string, bundle?: Rolldown.OutputBundle): Page {
    const app = bundle && appIn(bundle)
    const rivApp = bundle && appIn(bundle, RIV_APP)
    const url = (name: string) => (config.base === './' || !config.base ? slashes(relative(dirname(relative(config.root, filename)), name)) || name : config.base + name)
    return {
      find(src) {
        const path = [src[0] === '/' ? join(config.root, src) : join(dirname(filename), src), join(config.publicDir, src)].map(slashes).find((path) => existsSync(path))
        if (path && server) {
          shown.add(path)
          server.watcher.add(path)
        }
        return path
      },
      async said() {
        const said = await saidBy(html, filename, config, server ? serving(server, filename) : building(emit, filename), (id) => isOurs(id, [own, player]), all.auto.free)
        return server ? all.auto.settledHere(said) : said
      },
      ...(server ? { at: (path) => config.base + served(path), score: (data) => serveScore(config, data) } : { put: (name, source) => url(emit.getFileName(emit.emitFile({ type: 'asset', name, source }))) }),
      ...(app && { app: url(app) }),
      ...(rivApp && { rivApp: url(rivApp) }),
      ...(bundle && {
        /** Vite has given it another name. */
        part(name) {
          // It bundles the worker once more, so its content is not that of ours.
          if (name === 'worker.js') return Object.keys(bundle).filter((name) => /\bworker-[\w-]+\.js$/.test(name)).map(url)[0]
          const source = readFileSync(player + name)
          const same = Object.values(bundle).find((file) => file.type === 'asset' && source.equals(Buffer.from(file.source)))
          return same && url(same.fileName)
        },
      }),
    }
  }

  return [
    imports({ choices: all, element: `${own}element.js`, player }),
    {
      name: 'bloddie:marks',
      configResolved: (resolved) => void (config = resolved),
      configureServer(started) {
        server = started
        bind(started)
      },
      // No module stands for them.
      hotUpdate({ file }) {
        if (shown.has(file) && this.environment.name === 'client') this.environment.hot.send({ type: 'full-reload' })
      },
      buildStart() {
        emit = this as unknown as Rolldown.PluginContext
      },
      // Pages are made here, and Rollup, which Vite had before version 8, only takes files for them from this moment on.
      generateBundle: {
        order: 'pre',
        handler() {
          emit = this as unknown as Rolldown.PluginContext
        },
      },
      // Before Vite, which bundles the player for those that need it.
      transformIndexHtml: {
        order: 'pre',
        async handler(html, { filename }) {
          if (!server) all.loose.add(await loose(html, config.publicDir))
          const page = pageOf(html, filename)
          const [marked] = await mark([html], page, all)
          // For tags and scripts, so that the page does not get it twice.
          if (marked!.includes('data-compiled="app/')) emit.emitFile({ type: 'chunk', id: APP, name: 'bloddie' })
          if (marked!.includes('data-riv="app"')) emit.emitFile({ type: 'chunk', id: RIV_APP, name: 'bloddie-riv' })
          const said = await page.said()
          // A local tag can point at the very file a script imports. Only a hashed URL identifies a server-built import.
          const src = marked!.includes('data-compiled="auto/') ? AUTO : needsElement(marked!, writtenFor(said)) ? ELEMENT : undefined
          const own = server && said.settled?.length && (said.element || src === ELEMENT)
          return { html: marked!, tags: [...(src ? [{ tag: 'script', attrs: { type: 'module', src }, injectTo: 'head-prepend' as const }] : []), ...(own ? [OWN_ENGINE] : [])] }
        },
      },
      closeBundle: (error?: unknown) => say(error),
    },
    {
      name: 'bloddie:pages',
      // After Vite: it would not find files that this has only just made.
      transformIndexHtml: {
        order: 'post',
        async handler(html, { filename, bundle }) {
          const done = await fill(html, pageOf(html, filename, bundle as Rolldown.OutputBundle | undefined), all)
          if (server) say()
          return done
        },
      },
    },
  ]
}
