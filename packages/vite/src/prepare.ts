/** From a Lottie file on disk to what a build has to put somewhere. Knows nothing about bundlers. */
import { readFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { moduleUrls } from '../../player/src/worker/modules.ts'
import { compile, UnfitError, type Moment } from './compile.ts'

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
  report: string
}

const names = Object.keys(moduleUrls)
const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`
const zipped = (data: Uint8Array | string) => gzipSync(data, { level: 9 }).length

export async function prepare(file: string, moment: Moment | undefined, limits: Limits): Promise<Prepared> {
  const source = await readFile(file)
  const extension = /\.[^.]*$/.exec(file)![0]
  const name = basename(file, extension)
  const before = extension === '.lottie' ? source.length : zipped(source)
  const missing: string[] = []
  const load = ({ path }: { path: string }) =>
    /^https?:/.test(path) ? undefined : readFile(join(dirname(file), path)).catch(() => void missing.push(path))
  try {
    const { data, still, stillProblem, needs, modules, width, height } = await compile(source, { load, ...(moment && { still: moment }) })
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
    return { name, data, extension: '.blo', hash: `#${needs}`, width, height, still: picture, report: notes.join(', ') }
  } catch (error) {
    if (!(error instanceof UnfitError)) throw error
    let size = { w: 0, h: 0 }
    try {
      size = JSON.parse(source.toString())
    } catch {
      // Then the player finds out.
    }
    return { name, data: source, extension, hash: '', width: size.w, height: size.h, still: undefined, report: `not compiled: ${error.message}` }
  }
}

/** Shorter than base64, and compresses better. */
export const dataUri = (svg: string) => 'data:image/svg+xml,' + svg.replace(/"/g, "'").replace(/%/g, '%25').replace(/#/g, '%23')
