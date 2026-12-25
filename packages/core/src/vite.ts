/** `import hero from './hero.json?bloddie'` in Vite, and the files of the player. */
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Plugin, ResolvedConfig } from 'vite'
import type { BuiltAnimation } from '../../vite/src/markup.ts'
import type { Prepared } from '../../vite/src/prepare.ts'
import { QUERY } from './attributes.ts'
import type { Choices } from './choice.ts'
import { imported } from './pages.ts'

export interface Imports {
  choices: Choices
  /** What stands for `bloddie/element`. */
  element: string
  /** Where the player is. */
  player: string
  /** Hears of each import, and may add code after what it exports as `it`. */
  heard(path: string, query: string, server: boolean, it: Prepared, no: string | undefined): string
}

export function imports({ choices, element, player, heard }: Imports): Plugin {
  let config: ResolvedConfig
  return {
    name: 'bloddie',
    enforce: 'pre',

    config: () => ({ optimizeDeps: { exclude: ['bloddie'] } }),

    configResolved(resolved) {
      config = resolved
      const { assetsInlineLimit: usual } = resolved.build
      // Inlined, the rarely needed parts of the worker would always be downloaded, a third larger.
      resolved.build.assetsInlineLimit = (path, content) =>
        path.startsWith(player) ? false : typeof usual === 'function' ? usual(path, content) : content.length < usual
    },

    async resolveId(id, importer) {
      if (id === 'bloddie/element') return element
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
      const { all, it, no } = await imported(path, query, choices, build ? put : undefined)
      // The development server serves the file itself.
      const src = build || all.elements ? '' : `import src from ${JSON.stringify(`${path}?url`)}\n`
      const style = all.still ? `import ${JSON.stringify(join(dirname(element), 'still.css'))}\n` : ''
      const code = heard(path, query, this.environment?.config.consumer === 'server', it, no)
      return { code: `${src}${style}const it = { ...${JSON.stringify(all satisfies BuiltAnimation)}${src && ', src'} }\n${code}\nexport default it`, moduleType: 'js' as const }
    },
  }
}

/** The folder of the player, as a bundler sees it. */
export const playerFolder = () => fileURLToPath(new URL('.', import.meta.resolve('bloddie')))
