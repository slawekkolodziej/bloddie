/** What the scripts of a page may do to its animations, as far as that can be told from their code. */

import { readFileSync } from 'node:fs'
import { isRivFile, QUERY } from './attributes.ts'
import type { Colors } from './convert.ts'
import { wantsSound, type Attributes, type Backend } from './elements.ts'

/** What the scripts and handlers in a page say, without those in files. */
export const inline = (html: string) =>
  [...html.matchAll(/<script\b[^>]*>([^]*?)<\/script>|\son\w+\s*=\s*("[^"]*"|'[^']*')/gi)].map(([, script, handler]) => script ?? handler!.slice(1, -1)).join('\n')

/** Comments on lines of their own say nothing, but keep their place. */
const silent = (code: string) => code.replace(/^[^\S\n]*(?:\/\/.*|\/\*[^]*?\*\/)/gm, (text) => text.replace(/./g, ' '))

/** A module, or what a page says itself. */
export interface Script {
  /** For messages. */
  name: string
  code: string
  /** It comes from a package, so it can only mean an animation of the page that it names. */
  library?: boolean
  imports: Script[]
  /** What somebody wrote, where the code is made from that. */
  source?(): string
}

/** A .riv file, the state machine that somebody wants of it, and what is to draw it. */
export interface RivImport {
  path: string
  machine?: string | false
  render?: string
}

/** What the scripts of a page say and bring. */
export interface Said {
  scripts: Script[]
  /** Whether one of them brings `<bloddie-player>` with the engine. */
  element: boolean
  /** Who needs the engine, in words. */
  engine: string[]
  /** Who brings compiled files, and with them their player. */
  compiled: { path: string; backend: Backend; colors: Colors; who: string }[]
  /** Who brings files without a word about what is to play them, where that is up to the build. */
  auto: Auto[]
  /** The same, once that is decided. */
  settled?: Auto[]
  /** Which .riv files they bring, and with them their own player. */
  rivs: RivImport[]
  /** They bring `bloddie/riv` or `bloddie/optimized`, which have players of their own. */
  others?: boolean
}

export interface Auto { path: string; colors: Colors; attributes: Attributes; who: string }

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
  /** Packages that a bundler keeps elsewhere. */
  isLibrary?(id: string): boolean
  /** Whether imports that do not say what plays them get what is lightest. Else they bring the engine. */
  auto?: boolean
}

/** Modules that the plugins of this package make up. */
const OWN = /^\0(virtual:|\/@)?bloddie[-:/]/
const PACKAGE = /^.*[\\/](?=node_modules[\\/])/

/** An animation that is imported for compiled files, and what is to draw it. `slots` insists on colors that can change, where the build cannot see who does it. */
export function compiledImport(id: string) {
  const [path, query] = id.split('?') as [string, string?]
  const all = new URLSearchParams(QUERY.test(id) && !isRivFile(path) ? query : '')
  const [render, theme] = [all.get('render'), all.get('theme')]
  return render === 'raster' || render === 'canvas' ? { path, backend: render as Backend, colors: { ...(theme && { theme }), ...(all.has('slots') && { slots: true }) } as Colors } : undefined
}

/** An import that says nothing about what is to play it. Sound takes the engine. */
export function autoImport(id: string) {
  const [path, query] = id.split('?') as [string, string?]
  const all = new URLSearchParams(query)
  const theme = all.get('theme')
  return QUERY.test(id) && !isRivFile(path) && !all.has('render') && !wantsSound({ sound: all.get('sound') ?? undefined }) ? { path, colors: (theme ? { theme } : {}) as Colors, attributes: Object.fromEntries(all) as Attributes } : undefined
}

/** Whether an import is for the engine, and brings it: all that ask for nothing else, unless the build chooses for those that say nothing. */
export const bringsEngine = (id: string) => QUERY.test(id) && !isRivFile(id.split('?')[0]!) && !compiledImport(id) && !/[?&]render=css\b/.test(id)

/** Which state machine of a .riv file attributes ask for: one with a name, or none. */
export const machineOf = ({ 'state-machine': name }: Record<string, string | undefined>): { machine?: string | false } =>
  name === 'false' ? { machine: false } : name && name !== 'true' ? { machine: name } : {}

/** Whether an import brings the player for .riv files, and what it wants of it. */
export function rivImport(id: string): RivImport | undefined {
  const [path, query] = id.split('?') as [string, string?]
  if (!QUERY.test(id) || !isRivFile(path)) return
  const all = Object.fromEntries(new URLSearchParams(query))
  return all.render === 'css' ? undefined : { path, ...machineOf(all), ...(all.render && { render: all.render }) }
}

/** Reads some modules, and all that they import. */
export async function follow<T>(starts: Iterable<T>, { at, read, isOurs, name, isLibrary, auto }: Modules<T>): Promise<Said> {
  const all: Said = { scripts: [], element: false, engine: [], compiled: [], auto: [], rivs: [] }
  const seen = new Map<T, Script | undefined>()
  const walk = async (it: T, from: string): Promise<Script | undefined> => {
    const id = at(it)
    // What other plugins make up may bring the whole app. Our own wait for what is found here.
    const made = id[0] === '\0'
    if (seen.has(it) || (made && (!auto || OWN.test(id)))) return seen.get(it)
    seen.set(it, undefined)
    const path = id.split('?')[0]!
    if (QUERY.test(id)) {
      const compiled = compiledImport(id)
      const riv = rivImport(id)
      if (riv) all.rivs.push(riv)
      const who = `${from} imports ${name(path)}`
      const free = auto && autoImport(id)
      if (free) all.auto.push({ ...free, who })
      else if (compiled) all.compiled.push({ ...compiled, who: `${who} with "render=${compiled.backend}"` })
      else if (bringsEngine(id)) {
        all.element = true
        all.engine.push(who)
      }
      return
    }
    // In whatever copy, also without the element: `Player` alone is the engine, too.
    const [, part] = /\/dist\/(?:plugins\/)?(element|index|riv|optimized)\.js$/.exec(slashes(path)) ?? []
    if (part === 'riv' || part === 'optimized') {
      if (isOurs(id) || slashes(path).includes('/bloddie/')) all.others = true
    } else if (part && (isOurs(id) || slashes(path).includes('/bloddie/'))) {
      all.element ||= part === 'element'
      all.engine.push(`${from} imports the player`)
      return
    }
    if (isOurs(id)) return
    const { code, imports } = await read(it)
    const library = made || PACKAGE.test(path) || !!isLibrary?.(id)
    const script: Script = { name: made ? path.slice(1) : path ? slashes(PACKAGE.test(path) ? path.replace(PACKAGE, '') : name(path)) : from, code: silent(code ?? ''), library, imports: [], source: () => (made ? (code ?? '') : readFileSync(path, 'utf8')) }
    seen.set(it, script)
    all.scripts.push(script)
    for (const next of imports) {
      const other = await walk(next, script.name)
      if (other) script.imports.push(other)
    }
    return script
  }
  for (const it of starts) await walk(it, 'the page')
  return all
}

/** Adds what a page says itself, and its scripts that no bundler reads. Any of these can reach what the others leave in `window`. */
export function withPage(said: Said, name: string, html: string, files: { name: string; code: string }[] = []): Said {
  const loose: Script[] = files.map(({ name, code }) => ({ name, code: silent(code), imports: [] }))
  return { ...said, scripts: [...said.scripts, ...loose, { name: slashes(name), code: silent(inline(html)), imports: [...said.scripts, ...loose], source: () => html }] }
}

/** A word about the player, and not the name of a folder in a path, as Rollup writes them into packages. */
const KNOWS = /(?<!\/)bloddie|node_modules\/bloddie/i
/** The scripts that may be about compiled imports. Nobody can tell which they mean, but packages would have to know the player. */
export const ownScripts = ({ scripts }: Pick<Said, 'scripts'>) => scripts.filter(({ library, code }) => !library || KNOWS.test(code))
export const codeOf = (said: Pick<Said, 'scripts'>) => ownScripts(said).map(({ code }) => code).join('\n')

/** Why some scripts cannot be on one page. */
export function conflict({ engine, compiled }: Said) {
  if (!engine.length || !compiled.length) return
  return `A page can only have one player. ${compiled[0]!.who}, but ${engine[0]}, which needs the engine. ` +
    `Compiled imports load their player by themselves, so remove imports of the player. If you need the engine, remove "render=${compiled[0]!.backend}" instead.`
}

/**
 * What in a script may be about this animation, and where: any player at all (but `bloddie-player#hero` is only that one),
 * or a string or selector with its id or class. A package has to look for it: words such as "type" are in many.
 */
export function mention({ code, library }: Pick<Script, 'code' | 'library'>, { id = '', class: classes = '' }: Record<string, string | undefined>) {
  const any = /\bbloddie-player\b(?![#.][\w-])/.exec(code)
  if (any) return { name: 'bloddie-player', at: any.index, text: any[0] }
  // `it.hero` is no selector, but may be the element in a page of whoever writes both.
  const before = library ? '\\b(?:getElementById|getElementsByClassName)\\(\\s*["\'`]|(?:(?<![\\w$)\\]])|\\bbloddie-player)[.#]' : '["\'`.#]'
  for (const name of [id, ...classes.split(/\s+/)]) {
    const found = name && new RegExp(`(?:${before})${escaped(name)}(?![\\w-])`).exec(code)
    if (found) return { name, at: found.index, text: found[0] }
  }
}

export const escaped = (text: string) => text.replace(/[^\w-]/g, '\\$&')

/** A script that may be about an animation, and the one that mentions it. */
export type About = Script & { who: string }

/**
 * The scripts that may be about an animation: those that mention it, and of the others those that import one of them or
 * that one of them imports, however far away, since elements are handed on. A package that does not know it is none.
 */
export function about(scripts: Script[], attributes: Record<string, string | undefined>): About[] {
  const who = new Map<Script, string>()
  for (const script of scripts) if (mention(script, attributes)) who.set(script, script.name)
  if (!who.size) return []
  const above = new Map<Script, Script[]>()
  for (const script of scripts) for (const next of script.imports) above.set(next, [...(above.get(next) ?? []), script])
  const first = [...who.keys()]
  for (const next of [(it: Script) => it.imports, (it: Script) => above.get(it) ?? []]) {
    const all = new Map(first.map((it) => [it, it.name]))
    // More are added on the way.
    for (const [it, name] of all) for (const other of next(it)) if (!all.has(other)) all.set(other, name)
    for (const [it, name] of all) if (!it.library && !who.has(it)) who.set(it, name)
  }
  return scripts.flatMap((it) => (who.has(it) ? [{ ...it, who: who.get(it)! }] : []))
}

/** Which file and line that is. Bundlers print code anew, so its `text` is looked up in what somebody wrote. */
export function placeOf({ name, code, source }: Script, at: number, text: string) {
  const words = text.match(/[\w$-]+|\S/g)!.map((word) => (/["'`]/.test(word) ? '["\'`]' : escaped(word)))
  const rule = new RegExp(words.join('[\\s!]*'), 'g')
  let whole = code
  try {
    whole = source ? silent(source()) : code
  } catch {
    // It is no file.
  }
  const nth = [...code.slice(0, at).matchAll(rule)].length
  const all = [...whole.matchAll(rule)]
  const found = (all[nth] ?? all[0])?.index
  if (found === undefined) return name
  const start = whole.lastIndexOf('\n', found) + 1
  // In minified code the line says nothing.
  return `${name}:${whole.slice(0, start).split('\n').length}${found - start > 200 ? `:${found - start + 1}` : ''}`
}
