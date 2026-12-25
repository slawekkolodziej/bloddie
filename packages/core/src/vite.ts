/** `import hero from './hero.json?bloddie'` in Vite, and the files of the player: for the plugin, and for Astro. */
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin, ResolvedConfig } from 'vite'
import { QUERY } from './attributes.ts'
import type { Choices } from './choice.ts'
import type { BuiltAnimation } from './markup.ts'
import { imported } from './pages.ts'

export interface Imports {
  choices: Choices
  /** What stands for `bloddie/element`. */
  element: string
  /** Where the player is. */
  player: string
  /** Hears of each import, and may add code after what it exports as `it`. */
  heard?(path: string, query: string, server: boolean): string
}

const STYLE = /\.(css|s[ac]ss|less|styl|stylus|pcss|postcss)(\?|$)|[?&]type=style\b/

/** Whether what a module says is not about the animations of a page. */
export const isOurs = (id: string, folders: string[]) => folders.some((folder) => id.startsWith(folder)) || QUERY.test(id) || STYLE.test(id)

export function imports({ choices, element, player, heard }: Imports): Plugin {
  let config: ResolvedConfig
  return {
    name: 'bloddie',
    enforce: 'pre',

    config: () => ({ optimizeDeps: { exclude: ['bloddie', '@bloddie/vite', '@bloddie/astro'] } }),

    configResolved(resolved) {
      config = resolved
      const { assetsInlineLimit: usual } = resolved.build
      // Inlined, the rarely needed parts of the worker would always be downloaded, a third larger.
      resolved.build.assetsInlineLimit = (path, content) =>
        path.startsWith(player) ? false : typeof usual === 'function' ? usual(path, content) : content.length < usual
    },

    async resolveId(id, importer) {
      if (id === 'bloddie/element' || id === '/@bloddie/element') return element
      if (!QUERY.test(id)) return
      const [path, query] = id.split('?')
      const found = await this.resolve(path!, importer, { skipSelf: true })
      return found && `${found.id}?${query}`
    },

    async load(id) {
      if (!QUERY.test(id)) return
      const [path, query] = id.split('?') as [string, string]
      this.addWatchFile(path)
      const build = config.command === 'build'
      const put = (name: string, source: Uint8Array | string) => `__VITE_ASSET__${this.emitFile({ type: 'asset', name, source })}__`
      const all: BuiltAnimation = await imported(path, query, choices, build ? put : undefined)
      // The development server serves the file itself.
      const src = build || all.elements ? '' : `import src from ${JSON.stringify(`${path}?url`)}\n`
      const style = all.still ? `import ${JSON.stringify(join(dirname(element), 'still.css'))}\n` : ''
      const more = heard?.(path, query, this.environment?.config.consumer === 'server') ?? ''
      return { code: `${src}${style}const it = { ...${JSON.stringify(all)}${src && ', src'} }\n${more}\nexport default it`, moduleType: 'js' as const }
    },
  }
}

/** The folder of the player, as a bundler sees it. */
export const playerFolder = () => fileURLToPath(new URL('.', import.meta.resolve('bloddie')))
