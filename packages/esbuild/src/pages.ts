/** `<bloddie-player src="./hero.json">` in the HTML that Bun bundles. */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { isRivFile, TAG } from '../../core/src/attributes.ts'
import type { Choices } from '../../core/src/choice.ts'
import { fill, intoHead, mark, needsElement, type Page } from '../../core/src/pages.ts'
import { codeOf, conflict, slashes, withPage, type Said } from '../../core/src/scripts.ts'
import { rewrite, type Output } from './host.ts'
import { APP, ELEMENT, RIV_APP, type Pages, type Shared } from './plugin.ts'

/**
 * Bun gives names to files at the very end, and puts them into images, but not into animations. So a page has a list of
 * images for all its files until then, and elsewhere these, which Bun takes for files of somebody else.
 */
const PLACE = /https:\/\/bloddie\.invalid\/(\d+);/g
const LIST = /<template data-bloddie-files>([^]*?)<\/template>/
const LATER = 'the server of Bun only does that for render="css"'

const TYPES: Record<string, string> = { json: 'application/json', lottie: 'application/zip', rivb: 'application/x-rivb', svg: 'image/svg+xml', webp: 'image/webp', avif: 'image/avif', png: 'image/png', jpeg: 'image/jpeg' }
/** Nobody waits for a download from their own machine. */
const dataUrl = (name: string, data: Uint8Array | string) => `data:${TYPES[name.split('.').pop()!]};base64,${Buffer.from(data as string).toString('base64')}`

export function pages({ host, files, choices, report }: Shared): Pages {
  const { root, serves } = host
  /** What `mark` made of each. */
  const known = new Map<string, { marked: string; element: boolean }>()

  function pageOf(path: string, html: string, scripts: Said, used?: string[]): Page {
    const put = (id: string) => `https://bloddie.invalid/${(used!.includes(id) ? used!.indexOf(id) : used!.push(id) - 1)};`
    return {
      find: (src) => [src[0] === '/' ? join(root, src) : join(dirname(path), src), join(root, 'public', src)].find((path) => existsSync(path)),
      put: (name, data) => (serves ? dataUrl(name, data) : used ? put(files.add(name, data)) : ''),
      said: async () => withPage(scripts, slashes(relative(root, path)), html),
      rivApp: RIV_APP,
      ...(used && { app: APP, part: (name: string) => put(files.part(name)) }),
    }
  }

  /** A server never knows all scripts of a page, so there the engine plays all that nobody wants as CSS. */
  const plain: Choices = {
    ...choices, render: 'engine', warn: () => {}, tell: (path, it, no, how) => choices.tell(path, it, no, isRivFile(path) ? how : undefined),
    objection: (attributes, it, left) => (choices.forced(attributes) ? choices.objection(attributes, it, left) : LATER),
  }
  /** With a .riv file, as their player then is that of scripts, which Bun bundles. */
  const later: Said = { scripts: [], element: false, engine: [LATER], compiled: [], rivs: [{ path: '' }] }

  return {
    async look(app) {
      known.clear()
      const code: string[] = []
      for (const [path, starts] of app.pages) {
        const html = readFileSync(path, 'utf8')
        const said = await app.said(starts)
        const problem = conflict(said)
        if (problem) throw new Error(problem)
        for (const { path, backend, colors } of said.compiled) choices.share(path, backend, colors, true)
        said.rivs.forEach(choices.shareRiv)
        const page = pageOf(path, html, said)
        code.push(codeOf(await page.said()))
        const [marked] = await mark([html], page, choices)
        known.set(path, { marked: marked!, element: said.element })
      }
      return code
    },

    setup(build, ready) {
      build.onLoad({ filter: /\.html$/ }, async ({ path }) => {
        const html = readFileSync(path, 'utf8')
        if (!html.match(TAG)) return
        await ready()
        const used: string[] = []
        const page = pageOf(path, html, later, serves ? undefined : used)
        const { marked, element } = serves ? { marked: (await mark([html], page, plain))[0]!, element: false } : (known.get(path) ?? { marked: html, element: false })
        const player = needsElement(marked) && !element ? `<script type="module" src="${ELEMENT}"></script>` : ''
        const contents = await fill(intoHead(marked, player), page, serves ? plain : choices)
        if (serves) setTimeout(report, 200)
        const list = used.map((id) => `<img src="${id}">`).join('')
        return { contents: contents + (list && `<template data-bloddie-files>${list}</template>`), loader: 'html' }
      })

      build.onEnd(async ({ outputs = [] }) => {
        for (const [i, { path }] of outputs.entries()) {
          if (!path.endsWith('.html')) continue
          const html = await outputs[i]!.text()
          const list = LIST.exec(html)?.[1]
          if (list === undefined) continue
          const urls = [...list.matchAll(/src="?([^">\s]+)/g)].map(([, url]) => url!)
          await rewrite(outputs as Output[], i, html.replace(LIST, '').replace(PLACE, (_, i) => urls[i]!), build.config?.outdir)
        }
      })
    },
  }
}
