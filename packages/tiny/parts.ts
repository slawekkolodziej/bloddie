/** Which parts of the rasterizer the builds of blood/tiny have; see `dlist.BUILT`. */
import type { Film } from '../core/src/convert.ts'

export type Part = 'PIXELS' | 'LINES' | 'RAMPS' | 'LAYERS' | 'IMAGES' | 'FX' | 'BACKDROP' | 'SLOTS' | 'MESH' | 'SOFT'

/** Modules that the linked renderer needs for a tape. See bl_needs in docs/abi.md. */
export function rendererMask(parts: Part[]) {
  const bits: Partial<Record<Part, number>> = {
    LINES: 1 << 21,
    RAMPS: 1 << 20,
    LAYERS: 1 << 19,
    BACKDROP: 1 << 23,
    FX: 2,
    SOFT: 1 << 26,
    IMAGES: 64,
    MESH: 1 << 25,
  }
  return parts.reduce((all, part) => all | (bits[part] ?? 0), 0)
}

/** Unified renderer + reader bitmask for a build name (from `optimize()` / `.name.bin`). */
export function maskOfBuild(build: string): number {
  const prog = /^(acts|reel)-/.test(build)
  let mask = prog ? (1 << 28) | (build.startsWith('acts-') ? 1 << 29 : 0) : 0
  const shape = prog ? build.replace(/^(acts|reel)-/, '').replace(/-(core|mark)$/, '') : build.replace(/-acts$/, '').replace(/-slots$/, '')
  if (shape === 'lines' || shape === 'drawings' || shape === 'pictures' || shape === 'effects' || shape === 'all' || shape === 'full') mask |= 1 << 21
  if (shape === 'drawings' || shape === 'pictures' || shape === 'effects' || shape === 'all' || shape === 'full') mask |= (1 << 19) | (1 << 20) | (1 << 23)
  if (shape === 'images' || shape === 'pictures' || shape === 'full' || (!prog && shape === 'all')) mask |= 64 | (1 << 25)
  if (shape === 'effects' || shape === 'all' || shape === 'full') mask |= 2 | (1 << 26) | (1 << 19) | (1 << 20) | (1 << 23)
  return mask
}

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
  effects: [...rich, 'FX'],
  all: [...rich, 'IMAGES', 'FX'],
  /** Where a script or a theme changes colors. Their workers are others, too. */
  'lines-slots': ['PIXELS', 'LINES', 'SLOTS'],
  'all-slots': [...rich, 'IMAGES', 'FX', 'SLOTS'],
}

/** Whether the worker for a build has to know of slots, and of images. */
export const hasSlots = (build: string) => /-slots\b/.test(build)
export const hasImages = (build: string) => /images/.test(build) || !!BUILDS[plain(build)]?.includes('IMAGES')

/** A build with `-acts` behind its name is the same wasm with the worker and the page script for files with a state machine. */
export const ACTING = '-acts'
export const isActing = (build: string) => build.endsWith(ACTING)
export const plain = (build: string) => (isActing(build) ? build.slice(0, -ACTING.length) : build)

/** Both parts of the worker cost only where they are needed. The browser draws where there is just a clock. */
export const workerOf = (build: string) => isActing(build) ? 'raster-acts' : `${/^clock/.test(build) ? 'canvas' : 'raster'}${hasImages(build) ? '-images' : ''}${hasSlots(build) ? '-slots' : ''}`

/** What it takes to draw a file. Blend modes are in the same part as effects, and those need layers. */
export function partsOf(n: Film['facts']): Part[] {
  const fx = n.blur || n.shadow || n['shadow-alone'] || n.blend
  const parts: Partial<Record<Part, unknown>> = { PIXELS: true, LINES: n.stroke, RAMPS: n.linear || n.radial, LAYERS: fx || n.soft || n.whole || n.matte || n.cut, IMAGES: n.image || n.mesh, MESH: n.mesh, FX: fx || n.soft, SOFT: n.soft, SLOTS: n.slots }
  return (Object.keys(parts) as Part[]).filter((part) => parts[part])
}

/** The smallest build for some files. */
export function buildFor(...files: Film['facts'][]): string {
  const parts = files.flatMap(partsOf)
  const build = Object.keys(BUILDS).find((name) => parts.every((part) => BUILDS[name]!.includes(part)))!
  return build + (files.some((file) => file.acted) ? ACTING : '')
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
