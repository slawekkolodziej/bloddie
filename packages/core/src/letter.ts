/** How the compiler gets the fonts for text in animations. What is in them only blood/font knows. */
import { basename } from 'node:path'
import { brotliDecompressSync, inflateSync } from 'node:zlib'
import { start, type ConvertOptions } from './convert.ts'
import { clean } from './words.ts'

export interface FontFile {
  path: string
  /** Changes with the file. */
  stamp: string
  system?: boolean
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
type Read = NonNullable<ConvertOptions['read']>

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
function cardsOf({ path, stamp }: FontFile, precompile: WebAssembly.Module, read: Read) {
  const key = `${path} ${stamp}`
  let known = cards.get(key)
  if (!known) {
    known = []
    try {
      const data = read(path)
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
export async function letter(own: Compiler, h: bigint, precompile: WebAssembly.Module, load: ConvertOptions['load'], files: FontFile[] = [], read: Read = () => new Uint8Array()): Promise<(() => FontUse[]) | undefined> {
  const { x, put, bytes, text } = own
  const bytesOf = (text: string) => new TextEncoder().encode(text)
  const give = (index: number, name: string, data: Uint8Array, which = 0) => x.bc_font(h, index, which, ...put(bytesOf(name)), ...put(data), ...put(unpack(own, h, data)))

  x.bc_fonts(h)
  const wanted = text(h).split('\n').slice(0, -1).map((line) => line.split('\t') as [index: string, where: string, font: string, src: string]).map(([index, where, font, src]) => [index, where, clean(font, 80), src] as const)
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
    const all = some.flatMap((file) => cardsOf(file, precompile, read).map((card, which) => ({ file, card, which })))
    x.bc_pick(h, ...put(bytesOf(all.map(({ card }) => card).join('\n'))))
    for (const line of text(h).split('\n').slice(0, -1)) {
      const [index, ...picked] = line.split(' ').map(Number) as [number, ...number[]]
      for (const { file, which } of picked.map((i) => all[i]!)) {
        give(index, basename(file.path), read(file.path), which)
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
