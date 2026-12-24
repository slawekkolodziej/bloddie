/** From a Lottie file on disk to what a build has to put somewhere. Knows nothing about bundlers. */
import { readFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { moduleUrls } from '../../player/src/worker/modules.ts'
import { compile, UnfitError, type Moment, type Sheets } from './compile.ts'

export interface Limits {
  /** Pictures up to this many bytes, compressed, go into the page itself. */
  inline: number
  /** Larger ones than this are left out: they would hold up the engine more than they are worth. */
  most: number
}

export interface Prepared {
  /** File name without its extension. */
  name: string
  /** The compiled file, or the source if it has to stay as it is. */
  data: Uint8Array
  extension: string
  /** For the end of its URL. */
  hash: string
  width: number
  height: number
  still: { frame: number; svg: string; size: number } | undefined
  /** With the size that it adds to a page, and larger images apart. `bloddie:0` stands for the URL of the first. */
  elements: (Sheets & { size: number; images: { type: string; data: Buffer }[] }) | undefined
  /** Why there are none. */
  elementsProblem: string | undefined
  /** The size of the source, as a server sends it. */
  before: number
  report: string
}

const names = Object.keys(moduleUrls)
export const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`
const zipped = (data: Uint8Array | string) => gzipSync(data, { level: 9 }).length

/** With `segment`, also as elements, which takes longer: all frames are compared. */
export async function prepare(file: string, moment: Moment | undefined, limits: Limits, segment?: readonly number[]): Promise<Prepared> {
  const source = await readFile(file)
  const extension = /\.[^.]*$/.exec(file)![0]
  const name = basename(file, extension)
  const before = extension === '.lottie' ? source.length : zipped(source)
  const missing: string[] = []
  const load = ({ path }: { path: string }) =>
    /^https?:/.test(path) ? undefined : readFile(join(dirname(file), path)).catch(() => void missing.push(path))
  try {
    const { data, still, stillProblem, elements, elementsProblem, needs, modules, width, height } = await compile(source, { load, ...(moment && { still: moment }), ...(segment && { elements: segment }) })
    const uses = names.filter((_, i) => modules & (1 << i)).join(', ') || 'the core only'
    const notes = [`${kb(before)} -> ${kb(data.length)}`, `needs ${uses}`]
    if (missing.length) notes.push(`not found: ${missing.join(', ')}`)
    let picture: Prepared['still']
    if (still?.svg) {
      const size = zipped(still.svg)
      if (size > limits.most) notes.push(`no picture: it would be ${kb(size)}`)
      else {
        picture = { frame: still.frame, svg: still.svg, size }
        notes.push(`picture ${kb(size)}`)
      }
    } else if (moment) notes.push(`no picture: ${stillProblem ?? 'it starts empty'}`)
    return { name, data, extension: '.blo', hash: `#${needs}`, width, height, still: picture, elements: elements && apart(elements), elementsProblem, before, report: notes.join(', ') }
  } catch (error) {
    if (!(error instanceof UnfitError)) throw error
    let size = { w: 0, h: 0 }
    try {
      size = JSON.parse(source.toString())
    } catch {
      // Then the player finds out.
    }
    return { name, data: source, extension, hash: '', width: size.w, height: size.h, still: undefined, elements: undefined, elementsProblem: error.message, before, report: `not compiled: ${error.message}` }
  }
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
