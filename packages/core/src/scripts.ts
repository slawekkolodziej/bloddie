/** What the scripts of a page may do to its animations, as far as that can be told from their code. */

import { QUERY } from './attributes.ts'
import type { Colors } from './convert.ts'
import type { Backend } from './elements.ts'

/** What the scripts and handlers in a page say, without those in files. */
export const inline = (html: string) =>
  [...html.matchAll(/<script\b[^>]*>([^]*?)<\/script>|\son\w+\s*=\s*("[^"]*"|'[^']*')/gi)].map(([, script, handler]) => script ?? handler!.slice(1, -1)).join('\n')

/** What the scripts of a page say and bring. */
export interface Said {
  code: string
  /** Whether one of them brings `<bloddie-player>` with the engine. */
  element: boolean
  /** Who needs the engine, in words. */
  engine: string[]
  /** Who brings compiled files, and with them their player. */
  compiled: { path: string; backend: Backend; colors: Colors; who: string }[]
}

/** Windows writes paths with the others, and bundlers there sometimes. */
export const slashes = (path: string) => path.replaceAll('\\', '/')

interface Modules<T> {
  /** The path and query of a module. */
  at(it: T): string
  read(it: T): Promise<{ code: string | null | undefined; imports: readonly T[] }>
  /** Those that say `bloddie-player` without a meaning. */
  isOurs(id: string): boolean
  /** The name of a file in messages. */
  name(path: string): string
}

/** An animation that is imported for compiled files, and what is to draw it. `slots` insists on colors that can change, where the build cannot see who does it. */
export function compiledImport(id: string) {
  const [path, query] = id.split('?') as [string, string?]
  const all = new URLSearchParams(QUERY.test(id) ? query : '')
  const [render, theme] = [all.get('render'), all.get('theme')]
  return render === 'raster' || render === 'canvas' ? { path, backend: render as Backend, colors: { ...(theme && { theme }), ...(all.has('slots') && { slots: true }) } as Colors } : undefined
}

/** Whether an import is for the engine, and brings it: all that ask for nothing else. */
export const bringsEngine = (id: string) => QUERY.test(id) && !compiledImport(id) && !/[?&]render=css\b/.test(id)

/** Reads some modules, and all that they import. */
export async function follow<T>(starts: Iterable<T>, { at, read, isOurs, name }: Modules<T>): Promise<Said> {
  const all: Said = { code: '', element: false, engine: [], compiled: [] }
  const seen = new Set<T>()
  const walk = async (it: T, from: string) => {
    const id = at(it)
    if (seen.has(it) || id[0] === '\0') return
    seen.add(it)
    const path = id.split('?')[0]!
    if (QUERY.test(id)) {
      const compiled = compiledImport(id)
      const who = `${from} imports ${name(path)}`
      if (compiled) all.compiled.push({ ...compiled, who: `${who} with "render=${compiled.backend}"` })
      else if (bringsEngine(id)) {
        all.element = true
        all.engine.push(who)
      }
      return
    }
    // In whatever copy, also without the element: `Player` alone is the engine, too.
    const [, part] = /\/dist\/(?:plugins\/)?(element|index)\.js$/.exec(slashes(path)) ?? []
    if (part && (isOurs(id) || slashes(path).includes('/bloddie/'))) {
      all.element ||= part === 'element'
      return void all.engine.push(`${from} imports the player`)
    }
    if (isOurs(id)) return
    const { code, imports } = await read(it)
    all.code += `${code ?? ''}\n`
    for (const next of imports) await walk(next, path ? name(path) : from)
  }
  for (const it of starts) await walk(it, 'the page')
  return all
}

/** Why some scripts cannot be on one page. */
export function conflict({ engine, compiled }: Said) {
  if (!engine.length || !compiled.length) return
  return `${compiled[0]!.who}, but ${engine[0]}. The first brings the player for compiled files and the second needs the engine, and a page can only have one of them. ` +
    `Compiled imports need no import of the player. If something here needs the engine, leave "render=${compiled[0]!.backend}" out.`
}

/** What in the code may be about this animation: any player at all (but `bloddie-player#hero` is only that one), or a string or selector with its id or class. */
export function mention(code: string, { id = '', class: classes = '' }: Record<string, string | undefined>) {
  if (/\bbloddie-player\b(?![#.][\w-])/.test(code)) return 'bloddie-player'
  return [id, ...classes.split(/\s+/)].find((name) => name && new RegExp(`["'\`.#]${name.replace(/[^\w-]/g, '\\$&')}(?![\\w-])`).test(code))
}
