/** The end of a build: goes through the finished pages, where every script and every attribute is known. */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename, extname, join } from 'node:path'
import type { AstroConfig } from 'astro'
import { AstroError } from 'astro/errors'
import { attributesOf, TAG } from '../../core/src/attributes.ts'
import type { Choices } from '../../core/src/choice.ts'
import { filmUrl, linkedUrl, fill, intoHead, mark, needsElement, noCss, played, styledFor, type Page } from '../../core/src/pages.ts'
import { runtime } from '../../core/src/compiled.ts'
import { wantsSound, type Backend } from '../../core/src/elements.ts'
import { codeOf, slashes, withPage, type Said } from '../../core/src/scripts.ts'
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
  /** The one that starts the engine for imports that do not say what plays them. */
  live: string | undefined
  /** The same as `app` for .riv files. */
  rivApp: string | undefined
  /** What the scripts of a page say, by its HTML, and that without those which are written into it. */
  said(html: string): { scripts: Promise<Said>; rest: string }
  choices: Choices
  warn(text: string): void
}

/** Stands for the animation of a component, until its file gets a URL. */
const OURS = '/@bloddie-file/'
/** With `-riv` for those that a player of their own plays. */
const SCRIPT = /<!--bloddie(-riv)?-->([^]*?)<!--\/bloddie-->/g

/** Tells which files it has found in pages. */
export async function finish({ config, root, folder, player, app, live, rivApp, said, choices, warn }: Site) {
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
    const { scripts, rest: html } = said(whole.replace(SCRIPT, ''))
    const files: { name: string; code: string }[] = []
    for (const [, src] of html.matchAll(/<script\b[^>]*\ssrc\s*=\s*["']?(\/[^"'\s>]+)/gi)) {
      const file = join(folder, src!.slice(config.base.replace(/\/$/, '').length).replace(/\?.*$/, ''))
      if (!file.startsWith(join(folder, assets)) && existsSync(file)) files.push({ name: src!, code: readFileSync(file, 'utf8') })
    }
    return withPage(await scripts, name, html, files)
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
    const together: Said = { scripts: all.flatMap(({ scripts }) => scripts), element: all.some(({ element }) => element), engine: all.flatMap(({ engine }) => engine), compiled: all.flatMap(({ compiled }) => compiled), auto: all.flatMap(({ auto }) => auto), rivs: all.flatMap(({ rivs }) => rivs), others: all.some(({ others }) => others) }
    // Also without a tag: islands may write theirs later.
    const free = together.auto.length > 0
    if (!free && !group.some((i) => ours[i]!.includes('<bloddie-player'))) continue
    const lives = new Map(await Promise.all(together.auto.map(async it => [it, await choices.live(it.path, wantsSound(it.attributes), it.colors.machine)] as const)))
    const urls = new Map([...lives].map(([it, { data }]) => [it.colors, put(basename(it.path), data)]))
    const known = new Set(urls.values())
    choices.auto.start()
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
      known: free || together.compiled.length ? (src) => known.has(src) : undefined,
    }
    // Without a script that brings a player for all pages, this one gets what is enough for it.
    const own = free && !together.compiled.length
    const back = own ? choices.aside() : undefined
    const marked = await mark(group.map((i) => ours[i]!), page, choices)
    let start = ''
    if (free) {
      const compiled = await choices.auto.decide([together])
      if (compiled && own) for (const { path, colors } of choices.auto.films()) choices.share(path, choices.render as Backend, colors, true)
      if (compiled && choices.auto.linked && live) {
        const films = choices.auto.films().flatMap(({ path, film, colors }) => [urls.get(colors)!, linkedUrl(filmUrl(basename(path, extname(path)), film, put), film)])
        start = `<script type="module" src="${url(basename(live))}" data-films="${films.join('|')}"></script>`
      } else if (compiled && (own || !app)) {
        const player = own ? await choices.settle(codeOf(together)) : choices.app()!
        if (player.backend === 'raster' && live) {
          const films = choices.auto.films().flatMap(({ path, film, colors }) => [urls.get(colors)!, linkedUrl(filmUrl(basename(path, extname(path)), film, put), film)])
          start = `<script type="module" src="${url(basename(live))}" data-films="${films.join('|')}" data-compiled-only></script>`
        } else {
          const { films: page, worker, wasm, helpers } = runtime(player.build, player.sound)
          const ours = (path: string) => put(basename(path), readFileSync(path))
          const films = choices.auto.films().flatMap(({ path, film, colors }) => [urls.get(colors)!, filmUrl(basename(path, extname(path)), film, put)])
          start = `<script type="module" src="${ours(page)}" data-bloddie data-worker-url="${ours(worker)}" data-wasm-url="${[wasm, ...helpers].map(ours).join('#')}" data-films="${films.join('|')}"></script>`
        }
      } else if (choices.auto.styled()) {
        const css = put('css.js', readFileSync(runtime('').css))
        start = `<script type="module" src="${put('animations.js', `import{start}from"./${css.slice(css.lastIndexOf('/') + 1)}";start(${JSON.stringify(await styledFor(choices, put))})`)}"></script>`
      } else start = `<script type="module" src="${url(basename((compiled ? app : live)!))}"></script>`
      for (const it of together.auto) {
        const made = await choices.get(it.path, { ...it.attributes, render: 'engine' })
        // The next page decides anew.
        const [why, line] = [noCss(choices, it.path), played(choices, made, lives.get(it)!, it)]
        choices.tell(it.path, made, () => why, () => line)
        seen.add(it.path)
      }
    }
    for (const [at, i] of group.entries()) {
      const { name, html } = pages[i]!
      const live = needsElement(marked[at]!, page.known)
      if (live && !html.includes('<!--bloddie-->') && !together.element) warn(`${name} has a <bloddie-player> but no script that starts it. Write <Bloddie src="..."> instead, or add <script>import 'bloddie/element'</script>.`)
      const done = (await fill(marked[at]!, page, choices)).replace(SCRIPT, (_, riv, script) => (live && !riv ? script : ''))
      const plays = start && (all[at]!.auto.length || /<bloddie-player\b(?![^>]*\sdata-css[\s>=])/.test(done))
      writeFileSync(join(folder, name), plays ? intoHead(done, start) : done)
    }
    back?.()
  }
  choices.auto.start()
  return seen
}
