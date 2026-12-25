/**
 * The integration for Astro. `<Bloddie src={hero}>` writes an animation that the player plays. In a build, when all
 * pages are done and all scripts are known, those that can are turned into elements that only CSS moves.
 */
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AstroConfig, AstroIntegration } from 'astro'
import { QUERY } from '../../core/src/attributes.ts'
import { choices, type BloddieOptions } from '../../core/src/choice.ts'
import { imports, playerFolder } from '../../core/src/vite.ts'
import type { Prepared } from '../../vite/src/prepare.ts'
import { finish, type Site } from './finish.ts'
import { SOURCE } from './source.ts'

export type { BloddieOptions, CssLimits } from '../../core/src/choice.ts'

const element = fileURLToPath(new URL('./element.js', import.meta.url))
const own = fileURLToPath(new URL('.', import.meta.url))
const component = fileURLToPath(new URL('./Bloddie.astro', import.meta.url))
const WHERE = 'virtual:bloddie/where'
const STYLE = /\.(css|s[ac]ss|less|styl|stylus|pcss|postcss)(\?|$)|[?&]type=style\b/

export default function bloddie(given: BloddieOptions = {}): AstroIntegration {
  const options = { ...given }
  const player = playerFolder()
  let config: AstroConfig
  let root = ''
  let warn = console.warn
  let building = false
  /** The code of all scripts, without the player, and whether one of them brings that. */
  let scripts = ''
  let brings = false
  const heard = new Map<string, { it: Prepared; no: string | undefined }>()
  const all = choices(options, () => ({ root, whole: building, warn: (text) => warn(text) }))

  return {
    name: '@bloddie/astro',
    hooks: {
      'astro:config:setup'({ command, updateConfig, addMiddleware, config: { build } }) {
        building = command === 'build'
        // A worker is a bundle of its own, with other names: without this, its files would be there twice.
        const output = { assetFileNames: `${build.assets}/[name].[hash][extname]` }
        updateConfig({
          vite: {
            worker: { rollupOptions: { output } },
            optimizeDeps: { exclude: ['bloddie', '@bloddie/astro'] },
            ssr: { noExternal: ['@bloddie/astro'] },
            plugins: [
              imports({
                choices: all, element, player,
                heard(path, query, server, it, no) {
                  heard.set(`${path}?${query}`, { it, no })
                  if (!building && /(^|&)render=css(&|$)/.test(query)) all.tell(path, it, no)
                  return server ? `it[Symbol.for(${JSON.stringify(SOURCE.description)})] = ${JSON.stringify({ file: path.slice(root.length).replace(/^\//, ''), query })}` : ''
                },
              }),
              {
                name: 'bloddie:scripts',
                resolveId: (id) => (id === WHERE ? `\0${WHERE}` : undefined),
                load: (id) => (id === `\0${WHERE}` ? `export const folder = ${JSON.stringify(fileURLToPath(config.publicDir))}, base = ${JSON.stringify(config.base)}` : undefined),
                generateBundle() {
                  if (this.environment.name !== 'client') return
                  for (const id of this.getModuleIds()) {
                    // What is ours says `bloddie-player` without a meaning, except that it brings the player.
                    if (id.startsWith(player) || (id !== element && id.startsWith(own)) || QUERY.test(id) || STYLE.test(id)) continue
                    const module = this.getModuleInfo(id)
                    if (id === element) brings = !!module?.importers.some((from) => !from.startsWith(component))
                    else scripts += `${module?.code ?? ''}\n`
                  }
                },
              },
            ],
          },
        })
        if (!building) addMiddleware({ order: 'pre', entrypoint: new URL('./check.js', import.meta.url) })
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
        const site: Site = { config, root, folder: fileURLToPath(dir), player, scripts, brings, choices: all, warn }
        const seen = await finish(site)
        for (const [id, { it, no }] of heard) {
          const [path, query] = id.split('?') as [string, string]
          if (/(^|&)render=css(&|$)/.test(query)) all.tell(path, it, no)
          else if (!seen.has(path)) all.tell(path, it, 'no finished page has it. For islands and pages rendered on demand, "&render=css" in the import makes it CSS')
        }
        const lines = all.report()
        if (lines.length) logger.info(['Lottie animations:', ...lines].join('\n  '))
      },
    },
  }
}
