/** The end of a build: goes through the finished pages, where every script and every attribute is known. */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename, extname, join } from 'node:path'
import type { AstroConfig } from 'astro'
import { AstroError } from 'astro/errors'
import { attributesOf, needsPlayer, TAG } from '../../core/src/attributes.ts'
import type { Choices } from '../../core/src/choice.ts'
import { fill, inline, mark, type Page } from '../../core/src/pages.ts'
import { instead } from './instead.ts'
import { lost } from './lost.ts'
import { FILE } from './source.ts'

export interface Site {
  config: AstroConfig
  root: string
  /** Where the finished files are. */
  folder: string
  player: string
  scripts: string
  brings: boolean
  choices: Choices
  warn(text: string): void
}

/** Stands for the animation of a component, until its file gets a URL. */
const OURS = '/@bloddie/'
const SCRIPT = /<!--bloddie-->([^]*?)<!--\/bloddie-->/g

/** Tells which files it has found in pages. */
export async function finish({ config, root, folder, player, scripts, brings, choices, warn }: Site) {
  const { assets, assetsPrefix } = config.build
  const seen = new Set<string>()
  const names = new Map<string, string>()

  /** A file of the build with this content, which Astro has given a name that only it knows. */
  function same(name: string, data: Uint8Array | string) {
    const extension = extname(name)
    const start = basename(name, extension)
    const source = Buffer.from(data as string)
    if (!existsSync(join(folder, assets))) return
    return readdirSync(join(folder, assets)).find((other) => other.startsWith(start) && other.endsWith(extension) && source.equals(readFileSync(join(folder, assets, other))))
  }
  const url = (name: string) => {
    const prefix = typeof assetsPrefix === 'object' ? (assetsPrefix[extname(name).slice(1)] ?? assetsPrefix.fallback) : assetsPrefix
    return `${(prefix ?? config.base).replace(/\/$/, '')}/${assets}/${name}`
  }
  const put = (name: string, data: Uint8Array | string) => {
    const hash = createHash('sha256').update(data).digest('base64url').slice(0, 8)
    const key = name + hash
    let made = names.get(key) ?? same(name, data)
    if (!made) {
      made = `${basename(name, extname(name))}.${hash}${extname(name)}`
      mkdirSync(join(folder, assets), { recursive: true })
      writeFileSync(join(folder, assets, made), data)
    }
    names.set(key, made)
    return url(made)
  }
  const part = (name: string) => {
    // The worker is bundled once more, so its content is not that of ours.
    const made = name === 'worker.js' ? readdirSync(join(folder, assets)).find((other) => /^worker[-.][\w-]+\.js$/.test(other)) : same(name, readFileSync(player + name))
    return made && url(made)
  }

  const pages = readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((name) => name.endsWith('.html')).map((name) => {
    const html = readFileSync(join(folder, name), 'utf8')
    // The path at which browsers see it. Relative URLs start there.
    const path = `${config.base.replace(/\/$/, '')}/${name.replaceAll('\\', '/').replace(/(^|\/)index\.html$/, '$1')}`
    return { name, html, path }
  })

  // Astro can swap one page into another without a new start, so a script of any page may meet any animation.
  const code = [scripts]
  for (const { html } of pages) {
    code.push(inline(html.replace(SCRIPT, '')))
    for (const [, src] of html.matchAll(/<script\b[^>]*\ssrc\s*=\s*["']?(\/[^"'\s>]+)/gi)) {
      const file = join(folder, src!.slice(config.base.replace(/\/$/, '').length).replace(/\?.*$/, ''))
      if (!file.startsWith(join(folder, assets)) && existsSync(file)) code.push(readFileSync(file, 'utf8'))
    }
  }

  const page: Page = {
    find: (src) => (src.startsWith(OURS) ? join(root, src.slice(OURS.length)) : undefined),
    put,
    code: async () => code.join('\n'),
    ...(!config.security.csp && { part }),
    styled: true,
  }

  for (const { name, html, path } of pages) {
    if (!html.includes('<bloddie-player')) continue
    for (const [tag, text] of html.matchAll(TAG)) {
      const { src } = attributesOf(text!)
      const problem = src && lost(src, path, config.base, folder, root)
      if (problem) throw new AstroError(...instead(`${tag} in ${name}`, src))
    }
    // The picture is made again: only now it is known what decides about it.
    const ours = html.replace(new RegExp(`${TAG.source}[^]*?</bloddie-player>`, 'g'), (whole, text: string) => {
      const { [FILE]: file } = attributesOf(text)
      if (!file) return whole
      seen.add(join(root, file))
      const tag = whole.slice(0, whole.indexOf(text) + text.length)
      return `${tag.replace(/\ssrc="[^"]*"/, ` src="${OURS}${file.replace(/"/g, '&quot;')}"`).replace(new RegExp(`\\s${FILE}="[^"]*"`), '')}></bloddie-player>`
    })
    const result = await fill(await mark(ours, page, choices), page, choices)
    const live = needsPlayer(result)
    const started = SCRIPT.test(html)
    SCRIPT.lastIndex = 0
    if (live && !started && !brings) warn(`${name} has a <bloddie-player> but no script that starts it. Write <Bloddie src="..."> instead, or add <script>import 'bloddie/element'</script>.`)
    writeFileSync(join(folder, name), result.replace(SCRIPT, live ? '$1' : ''))
  }
  return seen
}
