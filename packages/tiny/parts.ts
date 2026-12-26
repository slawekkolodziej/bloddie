/** Which parts of the rasterizer the builds of blood/tiny have; see `dlist.BUILT`. */
import type { Film } from '../core/src/convert.ts'

/**
 * What compiled files look like. A build makes files and player together, but what `optimize()` gives may be kept for long, and shown with a player of another
 * version. So this has to go up with every change after which an old player cannot play a new file, or a new player an old one. Then add a file of the new
 * version to packages/core/test/formats, which optimized.spec.ts plays.
 */
export const FORMAT = 1

/** Whether a URL is one of a compiled file. `optimize()` adds the ending behind a `#` where it is missing. */
export const isCompiled = (url: string) => /^data:application\/octet-stream|\.bin([?#]|$)/.test(url)

export type Part = 'PIXELS' | 'LINES' | 'RAMPS' | 'LAYERS' | 'IMAGES' | 'FX' | 'BACKDROP' | 'SLOTS'

/** How many of the files that are like the corpus pay for the picture of what lies still: 20 in 200 of the larger builds, 1 in 110 of the others. */
const rich: Part[] = ['PIXELS', 'LINES', 'RAMPS', 'LAYERS', 'BACKDROP']

/** From small to large, the last with everything. These serve the files of the corpus best: a build for each mix would save 2 KB more. */
export const BUILDS: Record<string, Part[]> = {
  /** For a canvas that the browser draws, with `-images` and `-slots` behind it for the same wasm with other workers. */
  clock: [],
  shapes: ['PIXELS'],
  images: ['PIXELS', 'IMAGES'],
  lines: ['PIXELS', 'LINES'],
  drawings: rich,
  pictures: [...rich, 'IMAGES'],
  all: [...rich, 'IMAGES', 'FX'],
  /** Where a script or a theme changes colors. Their workers are others, too. */
  'lines-slots': ['PIXELS', 'LINES', 'SLOTS'],
  'all-slots': [...rich, 'IMAGES', 'FX', 'SLOTS'],
}

/** Whether the worker for a build has to know of slots, and of images. */
export const hasSlots = (build: string) => /-slots$/.test(build)
export const hasImages = (build: string) => /images/.test(build) || !!BUILDS[build]?.includes('IMAGES')

/** Both parts of the worker cost only where they are needed. The browser draws where there is just a clock. */
export const workerOf = (build: string) => `${/^clock/.test(build) ? 'canvas' : 'raster'}${hasImages(build) ? '-images' : ''}${hasSlots(build) ? '-slots' : ''}`

/** What it takes to draw a file. Blend modes are in the same part as effects, and those need layers. */
export function partsOf(n: Film['facts']): Part[] {
  const fx = n.blur || n.shadow || n['shadow-alone'] || n.blend
  const parts: Partial<Record<Part, unknown>> = { PIXELS: true, LINES: n.stroke, RAMPS: n.linear || n.radial, LAYERS: fx || n.whole || n.matte || n.cut, IMAGES: n.image, FX: fx, SLOTS: n.slots }
  return (Object.keys(parts) as Part[]).filter((part) => parts[part])
}

/** The smallest build for some files. */
export function buildFor(...files: Film['facts'][]): string {
  const parts = files.flatMap(partsOf)
  return Object.keys(BUILDS).find((name) => parts.every((part) => BUILDS[name]!.includes(part)))!
}

/** In 255ths. */
export type Color = [red: number, green: number, blue: number]
/** The slots and themes of a file for a build that has them. */
export interface Named {
  /** The color without a theme, and where it is in the file. */
  slots: Record<string, [color: Color, ...at: number[]]>
  /** Only what is not so without them. */
  wear: Record<string, Record<string, Color>>
  /** The theme that is on at first. */
  theme?: string
}
