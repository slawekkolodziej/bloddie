/** Font files for text in animations: where they are, and how the compiler gets them. What is in them only blood/font knows. */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import path, { basename, join, resolve } from 'node:path'
import { brotliDecompressSync, inflateSync } from 'node:zlib'
import { start, type ConvertOptions } from './convert.ts'

/**
 * Fonts for text whose outlines are not in the animation. The compiler takes the one with the same name, or the same
 * family, weight and style, and never another.
 */
export type Fonts = string | {
  /** Font files, or folders that have some: TrueType, OpenType, WOFF or WOFF2. */
  path?: string | string[]
  /** Also those of the machine that builds. Another one may not have them. */
  allowSystemFonts?: boolean
}

export interface FontFile {
  path: string
  /** Changes with the file. */
  stamp: string
  system?: boolean
}

const FONT = /\.(tt[fc]|ot[fc]|woff2?)$/i
/** More than a project has. Machines have some thousands. */
const MOST = 20_000

const SYSTEM: Partial<Record<NodeJS.Platform, string[]>> = {
  darwin: ['/System/Library/Fonts', '/Library/Fonts', join(homedir(), 'Library/Fonts')],
  win32: [join(process.env.WINDIR ?? 'C:\\Windows', 'Fonts'), join(homedir(), 'AppData/Local/Microsoft/Windows/Fonts')],
}
const UNIX = ['/usr/share/fonts', '/usr/local/share/fonts', join(homedir(), '.fonts'), join(homedir(), '.local/share/fonts')]

/** All files that the option stands for. */
export function fontFiles(fonts: Fonts | undefined, root: string): FontFile[] {
  if (!fonts) return []
  const { path = [], allowSystemFonts } = typeof fonts === 'string' ? { path: fonts } : fonts
  const all: FontFile[] = []
  const add = (path: string, system?: boolean) => {
    // A link can lead nowhere.
    const { size, mtimeMs } = statSync(path, { throwIfNoEntry: false }) ?? {}
    if (size) all.push({ path, stamp: `${size} ${mtimeMs}`, ...(system && { system }) })
  }
  const walk = (folder: string, system?: boolean) => {
    for (const name of readdirSync(folder, { recursive: true, encoding: 'utf8' }).sort()) if (FONT.test(name) && all.length < MOST) add(join(folder, name), system)
  }
  for (const it of [path].flat()) {
    const at = resolve(root, it)
    const found = statSync(at, { throwIfNoEntry: false })
    if (!found) throw new Error(`bloddie: there is no "${it}", which the option "fonts" names`)
    if (found.isDirectory()) walk(at)
    else add(at)
  }
  if (allowSystemFonts) {
    for (const folder of SYSTEM[process.platform] ?? UNIX) {
      try {
        walk(folder, true)
      } catch {
        // Not every machine has all of them.
      }
    }
  }
  return all
}

/** A font that text of an animation needs, by the name that it has there. */
export interface FontUse {
  font: string
  /** The file that the letters come from. There can be several for one font. Without it none was found. */
  path?: string
  system?: boolean
  /** Where the animation says it is. Builds download nothing. */
  url?: string
}

/** What fonts are called, by path and stamp: reading them all takes a while. */
const cards = new Map<string, string[]>()

type Compiler = ReturnType<typeof start>

/** WOFF has packed parts, and it takes a runtime with Brotli to get WOFF2 open. */
function unpack({ x, put, text }: Compiler, h: bigint, data: Uint8Array): Uint8Array {
  if (x.bc_packed(h, ...put(data)) < 0) return new Uint8Array()
  try {
    return Buffer.concat(text(h).split('\n').slice(0, -1).map((line) => {
      const [brotli, at, length, size] = line.split(' ').map(Number) as [number, number, number, number]
      return (brotli ? brotliDecompressSync : inflateSync)(data.subarray(at, at + length), { maxOutputLength: size })
    }))
  } catch {
    // It is damaged. The compiler says so when there is nothing.
    return new Uint8Array()
  }
}

/** One for each font in the file. */
function cardsOf({ path, stamp }: FontFile, precompile: WebAssembly.Module) {
  const key = `${path} ${stamp}`
  let known = cards.get(key)
  if (!known) {
    known = []
    try {
      const data = readFileSync(path)
      const own = start(precompile)
      const h = own.x.bc_open(...own.put(new Uint8Array()))
      own.x.bc_card(h, ...own.put(data), ...own.put(unpack(own, h, data)))
      known = own.text(h).split('\n').slice(0, -1)
    } catch {
      // Among all that a machine has, one that cannot be read is no reason to stop.
    }
    cards.set(key, known)
  }
  return known
}

/**
 * Gives the compiler the fonts that an animation needs. Nothing if it needs none, or else what answers, when all is
 * drawn, where they came from. Those that came with the animation are not worth a word.
 */
export async function letter(own: Compiler, h: bigint, precompile: WebAssembly.Module, load: ConvertOptions['load'], files: FontFile[] = []): Promise<(() => FontUse[]) | undefined> {
  const { x, put, bytes, text } = own
  const bytesOf = (text: string) => new TextEncoder().encode(text)
  const give = (index: number, name: string, data: Uint8Array, which = 0) => x.bc_font(h, index, which, ...put(bytesOf(name)), ...put(data), ...put(unpack(own, h, data)))

  x.bc_fonts(h)
  const wanted = text(h).split('\n').slice(0, -1).map((line) => line.split('\t') as [index: string, where: string, font: string, src: string])
  if (!wanted.length) return
  const near = new Set<number>()
  for (const [at, where, , path] of wanted) {
    const index = Number(at)
    if (where === 'in') {
      near.add(index)
      if (x.bc_enclosed(h, index) >= 0) give(index, 'the one in it', bytes(h).slice())
    } else if (path && load && !/^\w+:|^\/\//.test(path)) {
      const data = await load(path)
      if (!data) continue
      near.add(index)
      give(index, path, data)
    }
  }
  const given = new Map<number, FontFile[]>()
  // Those of the project first.
  for (const some of [files.filter(({ system }) => !system), files.filter(({ system }) => system)]) {
    if (!some.length) continue
    const all = some.flatMap((file) => cardsOf(file, precompile).map((card, which) => ({ file, card, which })))
    x.bc_pick(h, ...put(bytesOf(all.map(({ card }) => card).join('\n'))))
    for (const line of text(h).split('\n').slice(0, -1)) {
      const [index, ...picked] = line.split(' ').map(Number) as [number, ...number[]]
      for (const { file, which } of picked.map((i) => all[i]!)) {
        give(index, basename(file.path), readFileSync(file.path), which)
        given.set(index, [...(given.get(index) ?? []), file])
      }
    }
  }
  return () => {
    x.bc_used(h)
    const used = text(h).split('\n').slice(0, -1).map((line) => line.split(' ').map(Number) as [number, number])
    return wanted.flatMap(([at, , font, src]): FontUse[] => {
      const index = Number(at)
      const found = given.get(index)
      if (found) return [...new Set(used.flatMap(([font, i]) => (font === index ? [found[i]!] : [])))].map(({ path, system }) => ({ font, path, ...(system && { system }) }))
      return near.has(index) ? [] : [{ font, ...(/^https?:/.test(src) && { url: src }) }]
    })
  }
}

/** For the line of an animation in the report. */
export function textIn(fonts: FontUse[] = []) {
  const names = (own: boolean) => [...new Set(fonts.flatMap(({ path, system }) => (path && !system === own ? [basename(path)] : [])))].join(', ')
  return `${names(true) && `, text from ${names(true)}`}${names(false) && `, text from ${names(false)} of this system`}`
}

/** An animation that needs a font. `strict` is a build that fails without it. */
export type Letters = FontUse & { name: string; strict?: boolean }

interface Place {
  fonts: Fonts | undefined
  root: string
  /** Where a command starts, and for which system it is. */
  cwd: string
  platform?: NodeJS.Platform
  /** How the plugin is written in a config. */
  call: string
}

const list = (all: string[]) => (all.length < 2 ? all.join() : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`)
/** Each font once, with the animations that have it. */
function grouped(all: Letters[]) {
  const by = new Map<string, Letters & { names: string[] }>()
  for (const it of all) {
    const key = `${it.font}\n${it.path}`
    const { names } = by.get(key) ?? by.set(key, { ...it, names: [] }).get(key)!
    if (!names.includes(it.name)) names.push(it.name)
  }
  return [...by.values()]
}

/** Where the fonts of a project are, or could be, and the option for that if it says something else yet. */
function home({ fonts, root, call }: Place, system: boolean) {
  const paths = [(typeof fonts === 'string' ? fonts : fonts?.path) ?? []].flat()
  const known = paths.find((path) => statSync(resolve(root, path), { throwIfNoEntry: false })?.isDirectory())
  const folder = known ?? (statSync(join(root, 'src'), { throwIfNoEntry: false }) ? 'src/fonts' : 'fonts')
  const quoted = [...paths, folder].map((path) => `'${path.replace(/[\\']/g, '\\$&')}'`)
  const path = quoted.length > 1 ? `[${quoted.join(', ')}]` : quoted[0]
  return { folder, paths, config: known === undefined ? `${call}({ fonts: ${system ? `{ path: ${path}, allowSystemFonts: true }` : path} })` : undefined }
}

/** Ready to paste: copies files into a folder, under names that nothing there has. */
function copies(files: string[], folder: string, { root, cwd, platform = process.platform }: Place) {
  const windows = platform === 'win32'
  const { win32, posix } = path
  const { relative, basename, extname } = windows ? win32 : posix
  const quote = (text: string) => (windows ? `'${text.replace(/'/g, "''")}'` : /[$`"\\!]/.test(text) ? `'${text.replace(/'/g, `'\\''`)}'` : `"${text}"`)
  const bare = (text: string) => (/^[\w./\\][\w./\\-]*$/.test(text) ? text : quote(text))
  const target = resolve(root, folder)
  const to = relative(cwd, target) || '.'
  const there = statSync(target, { throwIfNoEntry: false })
  const taken = new Set((there ? readdirSync(target) : []).map((name) => name.toLowerCase()))
  const plain: string[] = []
  const renamed: [string, string][] = []
  for (const file of files) {
    let name = basename(file)
    for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${basename(file, extname(file))}-${i}${extname(file)}`
    taken.add(name.toLowerCase())
    if (name === basename(file)) plain.push(file)
    else renamed.push([file, name])
  }
  if (windows) {
    return [
      ...(there ? [] : [`New-Item -ItemType Directory -Force ${bare(to)} | Out-Null`]),
      ...(plain.length ? [`Copy-Item -LiteralPath ${plain.map(quote).join(', ')} ${bare(to)}`] : []),
      ...renamed.map(([file, name]) => `Copy-Item -LiteralPath ${quote(file)} ${bare(win32.join(to, name))}`),
    ].join('; ')
  }
  return [
    ...(there ? [] : [`mkdir -p ${bare(to)}`]),
    ...(plain.length ? [`cp ${plain.map(quote).join(' ')} ${bare(`${to}/`)}`] : []),
    ...renamed.map(([file, name]) => `cp ${quote(file)} ${bare(`${to}/${name}`)}`),
  ].join(' && ')
}

/** What can go wrong with the system's fonts, and how to settle it for good: one text for all animations of a build. */
export function systemFonts(all: Letters[], place: Place): string | undefined {
  const used = grouped(all.filter(({ path, system }) => path && system))
  if (!used.length) return
  const one = used.length < 2
  const strict = [...new Set(all.filter(({ system, strict }) => system && strict).map(({ name }) => name))]
  const free = all.some(({ system, strict }) => system && !strict)
  const { folder, config } = home(place, true)
  return [
    ...(one ? [`${list(used[0]!.names)}: text in the system font "${used[0]!.font}" (${used[0]!.path}).`] : ['System fonts in animations:', ...used.map(({ font, path, names }) => `  "${font}" (${path}) in ${list(names)}`)]),
    `A machine without ${one ? 'it' : 'one of them'}, CI for example, ${[free && 'gives the pages of such an animation the full engine instead', strict.length && `fails to build ${list(strict)}, because ${strict.length < 2 ? 'its import asks' : 'their imports ask'} for a compiled file`].filter(Boolean).join(', and ')}.`,
    `To get the same result everywhere, add the font${one ? '' : 's'} to the project. If ${one ? 'its license allows' : 'their licenses allow'} copies (those of fonts that come with Windows or macOS usually do not)${(place.platform ?? process.platform) === 'win32' ? ', in PowerShell' : ''}:`,
    `  ${copies([...new Set(used.map(({ path }) => path!))], folder, place)}`,
    ...(config ? [`  ${config}`] : []),
  ].join('\n')
}

/** The same from the other side, where there is no file for a font. */
export function missingFonts(all: Letters[], place: Place): string | undefined {
  const missing = grouped(all.filter(({ path }) => !path))
  if (!missing.length) return
  const allowed = typeof place.fonts === 'object' && !!place.fonts.allowSystemFonts
  const { folder, paths, config } = home(place, allowed)
  const places = [paths.length && `in ${list(paths)}`, allowed && 'on this system'].filter(Boolean)
  const them = missing.length < 2 ? 'it' : 'them'
  const at = (url?: string) => (url ? `, which the animation has at ${url}` : '')
  const where = places.length ? `was found ${places.join(' or ')}` : 'is in or next to the animation'
  return [
    ...(missing.length < 2
      ? [`${list(missing[0]!.names)}: text in the font "${missing[0]!.font}"${at(missing[0]!.url)}. No file for it ${where}, so only the full engine can show it.`]
      : [`No file for these fonts ${where}, so only the full engine can show them:`, ...missing.map(({ font, url, names }) => `  "${font}" in ${list(names)}${at(url)}`)]),
    `To have ${them} compiled, put the font file${missing.length < 2 ? '' : 's'} (TTF, OTF, WOFF or WOFF2) into ${folder}${config ? ' and name that in the config:' : '.'}`,
    ...(config ? [`  ${config}`] : []),
    allowed ? `Where the font is installed, a build says which file it is, with a command that copies it.` : `Or "allowSystemFonts: true" in the option "fonts" takes ${them} from a system that has ${them}.`,
  ].join('\n')
}
