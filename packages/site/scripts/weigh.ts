/**
 * Writes what each animation has become into the finished pages: `<data value="mark">` gets what the build has made of
 * the animation with `data-name="mark"`. The numbers are those of this very build, in bytes of gzip.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import type { AstroIntegration } from 'astro'

const size = (data: string | Uint8Array) => gzipSync(data, { level: 9 }).length
const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`

export function weigh(): AstroIntegration {
  let base = '/'
  return {
    name: 'weigh',
    hooks: {
      'astro:config:done': ({ config }) => void (base = config.base),
      'astro:build:done'({ dir, logger }) {
        const folder = fileURLToPath(dir)
        for (const name of readdirSync(folder).filter((it) => it.endsWith('.html'))) {
          const html = readFileSync(join(folder, name), 'utf8')
          const found = new Map<string, Record<string, string>>()
          for (const [, tag = '', inside = ''] of html.matchAll(/<bloddie-player([^>]*)>([^]*?)<\/bloddie-player>/g)) {
            const id = /data-name="([^"]*)"/.exec(tag)?.[1]
            if (!id || found.has(id)) continue
            const css = tag.includes('data-css')
            const src = /\ssrc="([^"#]*)/.exec(tag)?.[1]
            const file = src && join(folder, src.slice(base.replace(/\/$/, '').length))
            const source = ['json', 'lottie'].map((type) => new URL(`../src/anim/${id}.${type}`, import.meta.url)).find((it) => existsSync(it))
            if (!source) throw new Error(`${name}: there is no ${id}`)
            const json = readFileSync(source)
            if (!css && !(file && existsSync(file))) throw new Error(`${name}: nobody knows how large ${id} is`)
            found.set(id, { tier: css ? 'css' : file!.endsWith('.bin') ? 'compiled' : 'original', json: kb(size(json)), size: kb(css ? size(inside) : size(readFileSync(file!))), star: css && size(inside) > size(json) ? '*' : '' })
          }
          const filled = html.replace(/<data value="([\w-]+)\.(\w+)"([^>]*)><\/data>/g, (_, id: string, what: string, more: string) => {
            const text = found.get(id)?.[what]
            if (text === undefined) throw new Error(`${name}: ${id}.${what} is not known`)
            return text && `<data value="${text}"${more}>${text}</data>`
          })
          writeFileSync(join(folder, name), filled)
          logger.info(`${name}: ${kb(size(filled))} of HTML; ${[...found].map(([id, it]) => `${id} ${it.tier} ${it.size}`).join(', ')}`)
        }
      },
    },
  }
}
