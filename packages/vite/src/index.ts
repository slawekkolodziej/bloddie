/**
 * The Vite plugin: `<bloddie-player src="./hero.json">` in HTML, and `import hero from './hero.json?bloddie'`, become what
 * the core makes of them, in a build and in development.
 */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin, ResolvedConfig, Rolldown, ViteDevServer } from 'vite'
import { choices, type BloddieOptions } from '../../core/src/choice.ts'
import { fill, mark, needsElement, type Page } from '../../core/src/pages.ts'
import { APP, appIn, imports, isOurs, playerFolder } from '../../core/src/vite.ts'
import { building, saidBy, serving } from './scripts.ts'

export type { BloddieOptions, CssLimits } from '../../core/src/choice.ts'
export type { BuiltAnimation } from '../../core/src/markup.ts'

const own = fileURLToPath(new URL('../dist/', import.meta.url))

export default function bloddie(options: BloddieOptions = {}): Plugin[] {
  const player = playerFolder()
  let config: ResolvedConfig
  let server: ViteDevServer | undefined
  let emit: Rolldown.PluginContext
  /** Files of tags in HTML, in development. */
  const shown = new Set<string>()
  const all = choices(options, () => ({ root: config.root, cache: join(config.cacheDir, 'bloddie'), call: 'bloddie', warn: (text) => config.logger.warn(text) }))

  function say() {
    const lines = all.report()
    if (lines.length) config.logger.info(['Lottie animations:', ...lines].join('\n  '))
  }

  function pageOf(html: string, filename: string, bundle?: Rolldown.OutputBundle): Page {
    const app = bundle && appIn(bundle)
    const url = (name: string) => (config.base === './' || !config.base ? relative(dirname(relative(config.root, filename)), name) || name : config.base + name)
    return {
      find(src) {
        const path = [src[0] === '/' ? join(config.root, src) : join(dirname(filename), src), join(config.publicDir, src)].find((path) => existsSync(path))
        if (path && server) {
          shown.add(path)
          server.watcher.add(path)
        }
        return path
      },
      said: () => saidBy(html, config.root, config.publicDir, server ? serving(server, filename) : building(emit, filename), (id) => isOurs(id, [own, player])),
      ...(server ? { at: (path) => `${config.base}@fs${path}` } : { put: (name, source) => url(emit.getFileName(emit.emitFile({ type: 'asset', name, source }))) }),
      ...(app && { app: url(app) }),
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
      configureServer: (started) => void (server = started),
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
          const [marked] = await mark([html], pageOf(html, filename), all)
          // For tags and scripts, so that the page does not get it twice.
          if (marked!.includes('data-compiled="app/')) emit.emitFile({ type: 'chunk', id: APP, name: 'bloddie' })
          return needsElement(marked!) ? { html: marked!, tags: [{ tag: 'script', attrs: { type: 'module', src: '/@bloddie/element' }, injectTo: 'head' }] } : marked
        },
      },
      closeBundle: say,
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
