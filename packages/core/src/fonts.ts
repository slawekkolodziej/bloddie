/** Font files for text in animations: where they are, and how the compiler gets them. What is in them only blood/font knows. */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, join, resolve } from 'node:path'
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

const FONT = /\.(ttf|otf|woff2?)$/i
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
    const { size, mtimeMs } = statSync(path)
    all.push({ path, stamp: `${size} ${mtimeMs}`, ...(system && { system }) })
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

/** For the report. */
export function textIn(fonts: FontFile[] = []) {
  const names = (some: FontFile[]) => [...new Set(some.map(({ path }) => basename(path)))].join(', ')
  const [own, system] = [names(fonts.filter(({ system }) => !system)), names(fonts.filter(({ system }) => system))]
  return `${own && `, text from ${own}`}${system && `, text from ${system} of this machine, which another one may not have`}`
}

/** What fonts are called, by path and stamp: reading them all takes a while. */
const cards = new Map<string, string>()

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

function cardOf({ path, stamp }: FontFile, precompile: WebAssembly.Module) {
  const key = `${path} ${stamp}`
  if (!cards.has(key)) {
    const data = readFileSync(path)
    const own = start(precompile)
    const h = own.x.bc_open(...own.put(new Uint8Array()))
    const fine = own.x.bc_card(h, ...own.put(data), ...own.put(unpack(own, h, data))) >= 0
    cards.set(key, fine ? own.text(h) : '')
  }
  return cards.get(key)!
}

/** Gives the compiler the fonts that an animation needs, and answers which of `files` they are. Nothing if it needs none. */
export async function letter(own: Compiler, h: bigint, precompile: WebAssembly.Module, load: ConvertOptions['load'], files: FontFile[] = []): Promise<FontFile[] | undefined> {
  const { x, put, bytes, text } = own
  const bytesOf = (text: string) => new TextEncoder().encode(text)
  const give = (index: number, name: string, data: Uint8Array) => x.bc_font(h, index, ...put(bytesOf(name)), ...put(data), ...put(unpack(own, h, data)))

  x.bc_fonts(h)
  const wanted = text(h).split('\n').slice(0, -1)
  if (!wanted.length) return
  for (const line of wanted) {
    const [, index, where, path] = /^(\d+) (in|at) ?(.*)/.exec(line)!
    if (where === 'in') {
      if (x.bc_enclosed(h, Number(index)) >= 0) give(Number(index), 'the one in it', bytes(h).slice())
    } else if (path && load && !/^\w+:|^\/\//.test(path)) {
      const data = await load(path)
      if (data) give(Number(index), path, data)
    }
  }
  const used: FontFile[] = []
  // Those of the project first.
  for (const some of [files.filter(({ system }) => !system), files.filter(({ system }) => system)]) {
    if (!some.length) continue
    x.bc_pick(h, ...put(bytesOf(some.map((file) => cardOf(file, precompile)).join('\n'))))
    for (const line of text(h).split('\n').slice(0, -1)) {
      const [index, ...picked] = line.split(' ').map(Number) as [number, ...number[]]
      for (const i of picked) {
        give(index, basename(some[i]!.path), readFileSync(some[i]!.path))
        used.push(some[i]!)
      }
    }
  }
  return used
}
