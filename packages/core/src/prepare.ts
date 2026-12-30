/** From a Lottie file on disk to what a build has to put somewhere. Knows nothing about bundlers. */
import { basename } from 'node:path'
import { gzipSync } from 'node:zlib'
import { isRivFile } from './attributes.ts'
import type { FontFile, FontUse } from './fonts.ts'
import type { Converted, ConvertOptions, Moment, Sheets } from './convert.ts'

export interface Limits {
  /** Pictures up to this many bytes, compressed, go into the page itself. */
  inline: number
  /** Larger ones than this are left out: they would hold up the engine more than they are worth. */
  most: number
}

/** Bytes before and after compression. */
export interface Sizes {
  before: number
  after: number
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
  /** Whether it has slots, which only the engine can change. */
  slots: boolean
  /** Whether anything in it sounds. */
  sounds: boolean
  /** The fonts of the project or of this system that it is drawn with. The engine does not have them. */
  fonts: FontUse[]
  /** With the size that it adds to a page, and larger images apart. `bloddie:0` stands for the URL of the first. */
  elements: (Sheets & { size: number; images: { type: string; data: Buffer }[] }) | undefined
  /** Why there are none. */
  elementsProblem: string | undefined
  /** For a .riv file: whether a state machine controls it, or why nothing can. */
  riv?: { acts: boolean; watermark?: boolean; problem?: string; warning?: string }
  /** Its size, as a server sends it. */
  before: number
  report: string
  /** What the build has done to its images, for the report. */
  images: string
}

interface More extends Pick<ConvertOptions, 'load' | 'fonts' | 'theme' | 'machine'> {
  convert(source: Uint8Array, options: ConvertOptions): Promise<Converted>
  limits: Limits
  /** Also as elements, which takes longer: all frames are compared. */
  segment?: readonly number[] | undefined
  /** The file as it was before its images got smaller. */
  original: Uint8Array
  sizes: Sizes
  /** Makes the images in a picture much smaller. */
  rough(svg: string): Promise<string>
}

/** Images in a picture travel twice, so more bytes than this are not worth it. */
const MAX_IMAGES = 30_000
/** One that is there several times hardly counts twice when it is packed. */
const imagesIn = (svg: string) => [...new Set(svg.match(/"data:image[^"]*/g))].reduce((sum, { length }) => sum + length * 0.75, 0)

export const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`
export const soundSavings = (sizes?: Sizes) => sizes?.before ? `, sounds ${kb(sizes.before)} -> ${kb(sizes.after)}` : ''
const zipped = (data: Uint8Array | string) => gzipSync(data, { level: 9 }).length

export async function prepare(file: string, source: Uint8Array, moment: Moment | undefined, { convert, limits, segment, load, fonts, theme, machine, original, sizes, rough }: More): Promise<Prepared> {
  const extension = /\.[^.]*$/.exec(file)![0]
  const name = basename(file, extension)
  const before = extension === '.lottie' ? original.length : zipped(original)
  const images = sizes.after < sizes.before ? `, images ${kb(sizes.before)} -> ${kb(sizes.after)}` : ''
  const it: Prepared = { name, data: source, extension, modules: 0, width: 0, height: 0, still: undefined, fonts: [], slots: false, sounds: false, elements: undefined, elementsProblem: undefined, before, report: kb(before) + images, images }
  try {
    const { still, stillProblem, elements, elementsProblem, fonts: used, slots, sounds, modules, width, height, riv } = await convert(source, { ...(machine !== undefined && { machine }), ...(load && { load }), ...(fonts && { fonts }), ...(theme && { theme }), ...(moment && { still: moment }), ...(segment && { elements: segment }) })
    Object.assign(it, { fonts: (used ?? []).filter(({ path }) => path), slots, sounds, modules, width, height, elements: elements && apart(elements), elementsProblem, ...(riv && { riv }) })
    if (riv?.watermark) it.report += ", plays Rive's watermark first (a paid-plan export has none)"
    if (!moment) return it
    let svg = still?.svg ?? ''
    const small = imagesIn(svg) > MAX_IMAGES
    if (small) svg = await rough(svg)
    const size = svg ? zipped(svg) : 0
    const problem = stillProblem ?? (!size ? 'the first frame is empty' : imagesIn(svg) > MAX_IMAGES ? 'its images are too large' : size > limits.most ? `it would have ${kb(size)}` : undefined)
    if (!problem) it.still = { frame: still!.frame, svg, size }
    it.report += problem ? `, no still: ${problem}` : `, still ${kb(size)}${small ? ', small' : ''}`
  } catch (error) {
    // The player says more about it.
    it.elementsProblem = (error as Error).message
    if (isRivFile(file)) it.riv = { acts: false, problem: it.elementsProblem }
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
