/** From a Lottie file on disk to what a build has to put somewhere. Knows nothing about bundlers. */
import { readFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { convert } from './apart.ts'
import type { Moment, Sheets } from './convert.ts'

export interface Limits {
  /** Pictures up to this many bytes, compressed, go into the page itself. */
  inline: number
  /** Larger ones than this are left out: they would hold up the engine more than they are worth. */
  most: number
}

export interface Prepared {
  /** File name without its extension. */
  name: string
  data: Uint8Array
  extension: string
  /** Bits of the engine's modules that it takes. */
  modules: number
  width: number
  height: number
  still: { frame: number; svg: string; size: number } | undefined
  /** With the size that it adds to a page, and larger images apart. `bloddie:0` stands for the URL of the first. */
  elements: (Sheets & { size: number; images: { type: string; data: Buffer }[] }) | undefined
  /** Why there are none. */
  elementsProblem: string | undefined
  /** Its size, as a server sends it. */
  before: number
  report: string
}

export const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`
const zipped = (data: Uint8Array | string) => gzipSync(data, { level: 9 }).length

/** With `segment`, also as elements, which takes longer: all frames are compared. */
export async function prepare(file: string, source: Uint8Array, moment: Moment | undefined, limits: Limits, segment?: readonly number[]): Promise<Prepared> {
  const extension = /\.[^.]*$/.exec(file)![0]
  const name = basename(file, extension)
  const before = extension === '.lottie' ? source.length : zipped(source)
  const load = (path: string) => (/^https?:/.test(path) ? undefined : readFile(join(dirname(file), path)).catch(() => undefined))
  const it: Prepared = { name, data: source, extension, modules: 0, width: 0, height: 0, still: undefined, elements: undefined, elementsProblem: undefined, before, report: kb(before) }
  try {
    const { still, stillProblem, elements, elementsProblem, modules, width, height } = await convert(source, { load, ...(moment && { still: moment }), ...(segment && { elements: segment }) })
    Object.assign(it, { modules, width, height, elements: elements && apart(elements), elementsProblem })
    if (!moment) return it
    const size = still?.svg ? zipped(still.svg) : 0
    if (size && size <= limits.most) it.still = { frame: still!.frame, svg: still!.svg, size }
    it.report += it.still ? `, picture ${kb(size)}` : `, no picture: ${size ? `it would be ${kb(size)}` : (stillProblem ?? 'it starts empty')}`
  } catch (error) {
    // The player says more about it.
    it.elementsProblem = (error as Error).message
  }
  return it
}

/** Takes images out of the page, unless they are smaller than what it takes to ask for them. */
function apart(elements: Sheets) {
  const all = new Map<string, string>()
  const html = elements.html.replace(/data:image\/(\w+)[^,]*,([^"]{1000,})/g, (_, type, data) => {
    if (!all.has(data)) all.set(data, type)
    return `bloddie:${[...all.keys()].indexOf(data)}`
  })
  const images = [...all].map(([data, type]) => ({ type, data: Buffer.from(data, 'base64') }))
  return { ...elements, html, images, size: zipped(html + elements.css) }
}

/** Shorter than base64, and compresses better. */
export const dataUri = (svg: string) => 'data:image/svg+xml,' + svg.replace(/"/g, "'").replace(/%/g, '%25').replace(/#/g, '%23')
