/**
 * The integration for Astro. `<Bloddie src={hero}>` writes an animation that the player plays. In a build, when all
 * pages are done and all scripts are known, those that can are turned into elements that only CSS moves.
 */
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AstroConfig, AstroIntegration } from 'astro'
import { choices, type BloddieOptions, type Choices } from '../../core/src/choice.ts'
import { ASK } from '../../core/src/pages.ts'
import { follow } from '../../core/src/scripts.ts'
import { imports, isOurs, playerFolder } from '../../core/src/vite.ts'
import { finish } from './finish.ts'
import { SOURCE } from './source.ts'

export type { BloddieOptions, CssLimits } from '../../core/src/choice.ts'

const element = fileURLToPath(new URL('./element.js', import.meta.url))
const own = fileURLToPath(new URL('.', import.meta.url))
const WHERE = 'virtual:bloddie/where'

export default function bloddie(given: BloddieOptions = {}): AstroIntegration {
  const options = { ...given }
  const player = playerFolder()
  let config: AstroConfig
  let root = ''
  let warn = console.warn
  /** Tells what the scripts of a page say, by its HTML. */
  let code = async (_: string) => ''
  const told: Parameters<Choices['tell']>[] = []
  const all = choices(options, () => ({ root, cache: fileURLToPath(new URL('bloddie', config.cacheDir)), warn: (text) => warn(text) }))

  return {
    name: '@bloddie/astro',
    hooks: {
      'astro:config:setup'({ command, updateConfig, addMiddleware, config: { build } }) {
        // A worker is a bundle of its own, with other names: without this, its files would be there twice.
        const output = { assetFileNames: `${build.assets}/[name].[hash][extname]` }
        updateConfig({
          vite: {
            worker: { rollupOptions: { output } },
            ssr: { noExternal: ['@bloddie/astro'] },
            plugins: [
              imports({
                // What becomes of most is only known at the end.
                choices: { ...all, tell: (...it) => told.push(it) }, element, player,
                heard(path, query, server) {
                  return server ? `it[Symbol.for(${JSON.stringify(SOURCE.description)})] = ${JSON.stringify({ file: path.slice(root.length).replace(/^\//, ''), query })}` : ''
                },
              }),
              {
                name: 'bloddie:scripts',
                resolveId: (id) => (id === WHERE ? `\0${WHERE}` : undefined),
                load: (id) => (id === `\0${WHERE}` ? `export const folder = ${JSON.stringify(fileURLToPath(config.publicDir))}, base = ${JSON.stringify(config.base)}` : undefined),
                generateBundle(_, bundle) {
                  if (this.environment.name !== 'client') return
                  const modules = new Map([...this.getModuleIds()].map((id) => {
                    const it = this.getModuleInfo(id)!
                    return [id, { code: it.code, imports: [...it.importedIds, ...it.dynamicallyImportedIds] }]
                  }))
                  const starts = Object.values(bundle).flatMap((it) => (it.type === 'chunk' ? [[basename(it.fileName), [it.facadeModuleId ?? [], it.moduleIds].flat()] as const] : []))
                  code = (html) => follow(starts.flatMap(([name, ids]) => (html.includes(name) ? ids : [])), (id) => isOurs(id, [own, player]), async (id) => modules.get(id) ?? { code: '', imports: [] })
                },
              },
            ],
          },
        })
        if (command !== 'build') addMiddleware({ order: 'pre', entrypoint: new URL('./check.js', import.meta.url) })
      },

      'astro:config:done'({ config: done, logger }) {
        config = done
        root = fileURLToPath(done.root)
        warn = (text) => logger.warn(text)
        if (done.security.csp && options.css !== false) {
          options.css = false
          logger.info('No animation becomes CSS by itself: the Content-Security-Policy of Astro forbids its styles.')
        }
      },

      async 'astro:build:done'({ dir, logger }) {
        const seen = await finish({ config, root, folder: fileURLToPath(dir), player, code, choices: all, warn })
        for (const [path, it, no] of told) {
          if (no !== ASK) all.tell(path, it, no)
          else if (!seen.has(path)) all.tell(path, it, 'no finished page has it. For islands and pages rendered on demand, "&render=css" in the import makes it CSS')
        }
        const lines = all.report()
        if (lines.length) logger.info(['Lottie animations:', ...lines].join('\n  '))
      },
    },
  }
}
