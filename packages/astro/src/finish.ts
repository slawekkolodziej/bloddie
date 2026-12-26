/** The end of a build: goes through the finished pages, where every script and every attribute is known. */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename, extname, join } from 'node:path'
import type { AstroConfig } from 'astro'
import { AstroError } from 'astro/errors'
import { attributesOf, TAG } from '../../core/src/attributes.ts'
import type { Choices } from '../../core/src/choice.ts'
import { fill, mark, needsElement, type Page } from '../../core/src/pages.ts'
import { conflict, slashes, withPage, type Said } from '../../core/src/scripts.ts'
import { instead } from './instead.ts'
import { lost } from './lost.ts'
import { FILE } from './source.ts'

export interface Site {
  config: AstroConfig
  root: string
  /** Where the finished files are. */
  folder: string
  player: string
  /** The script that starts the player for compiled imports, if it is one alone. */
  app: string | undefined
  rivApp: string | undefined
  /** What the scripts of a page say, by its HTML. */
  said(html: string): Promise<Said>
  choices: Choices
  warn(text: string): void
}

/** Stands for the animation of a component, until its file gets a URL. */
const OURS = '/@bloddie-file/'
/** With `-riv` for those that a player of their own plays. */
const SCRIPT = /<!--bloddie(-riv)?-->([^]*?)<!--\/bloddie-->/g

/** Tells which files it has found in pages. */
export async function finish({ config, root, folder, player, app, rivApp, said, choices, warn }: Site) {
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

  /** With the scripts in files that Astro has not made, but without the one that our component writes. */
  const saidBy = async (name: string, whole: string): Promise<Said> => {
    const html = whole.replace(SCRIPT, '')
    const scripts = await said(html)
    const files: { name: string; code: string }[] = []
    for (const [, src] of html.matchAll(/<script\b[^>]*\ssrc\s*=\s*["']?(\/[^"'\s>]+)/gi)) {
      const file = join(folder, src!.slice(config.base.replace(/\/$/, '').length).replace(/\?.*$/, ''))
      if (!file.startsWith(join(folder, assets)) && existsSync(file)) files.push({ name: src!, code: readFileSync(file, 'utf8') })
    }
    return withPage(scripts, name, html, files)
  }

  const ours = pages.map(({ name, html, path }) => {
    for (const [tag, text] of html.matchAll(TAG)) {
      const { src } = attributesOf(text!)
      const problem = src && lost(src, path, config.base, folder, root)
      if (problem) throw new AstroError(...instead(`${tag} in ${name}`, src))
    }
    // The picture is made again: only now it is known what decides about it.
    return html.replace(new RegExp(`${TAG.source}[^]*?</bloddie-player>`, 'g'), (whole, text: string) => {
      const { [FILE]: file } = attributesOf(text)
      if (!file) return whole
      seen.add(slashes(join(root, file)))
      const tag = whole.slice(0, whole.indexOf(text) + text.length)
      return `${tag.replace(/\ssrc="[^"]*"/, ` src="${OURS}${file.replace(/"/g, '&quot;')}"`).replace(new RegExp(`\\s${FILE}="[^"]*"`), '')}></bloddie-player>`
    })
  })

  // With `<ClientRouter />`, one page turns into another without a new start. So they share their scripts and one player.
  const whole = ours.some((html) => html.includes('astro-view-transitions-enabled'))
  for (const group of whole ? [[...pages.keys()]] : [...pages.keys()].map((i) => [i])) {
    const all = await Promise.all(group.map((i) => saidBy(pages[i]!.name, pages[i]!.html)))
    const together: Said = { scripts: all.flatMap(({ scripts }) => scripts), element: all.some(({ element }) => element), engine: all.flatMap(({ engine }) => engine), compiled: all.flatMap(({ compiled }) => compiled), rivs: all.flatMap(({ rivs }) => rivs) }
    // Also without a tag: islands may write theirs later.
    const problem = conflict(together)
    if (problem) throw new AstroError(`${pages[group[0]!]!.name}: ${problem}`)
    if (!group.some((i) => ours[i]!.includes('<bloddie-player'))) continue
    const page: Page = {
      find: (src) => (src.startsWith(OURS) ? slashes(join(root, src.slice(OURS.length))) : undefined),
      put,
      said: async () => together,
      // Pages on demand are not among these.
      whole,
      ...(!config.security.csp && { part }),
      ...(app && { app: url(basename(app)) }),
      ...(rivApp && { rivApp: url(basename(rivApp)) }),
      styled: true,
    }
    const marked = await mark(group.map((i) => ours[i]!), page, choices)
    for (const [at, i] of group.entries()) {
      const { name, html } = pages[i]!
      const live = needsElement(marked[at]!)
      if (live && !html.includes('<!--bloddie-->') && !together.element) warn(`${name} has a <bloddie-player> but no script that starts it. Write <Bloddie src="..."> instead, or add <script>import 'bloddie/element'</script>.`)
      writeFileSync(join(folder, name), (await fill(marked[at]!, page, choices)).replace(SCRIPT, (_, riv, script) => (live && !riv ? script : '')))
    }
  }
  return seen
}
