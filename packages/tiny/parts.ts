/** Which parts of the rasterizer the builds of blood/tiny have; see `dlist.BUILT`. */
import type { Film } from '../vite/src/convert.ts'

export type Part = 'LINES' | 'RAMPS' | 'LAYERS' | 'IMAGES' | 'FX'

/** From small to large, the last with everything. These serve the files of the corpus best: a build for each mix would save 2 KB more. */
export const BUILDS: Record<string, Part[]> = {
  shapes: [],
  images: ['IMAGES'],
  lines: ['LINES'],
  drawings: ['LINES', 'RAMPS', 'LAYERS'],
  pictures: ['LINES', 'RAMPS', 'LAYERS', 'IMAGES'],
  all: ['LINES', 'RAMPS', 'LAYERS', 'IMAGES', 'FX'],
}

/** What it takes to draw a file. Blend modes are in the same part as effects, and those need layers. */
export function partsOf(n: Film['facts']): Part[] {
  const fx = n.blur || n.shadow || n['shadow-alone'] || n.blend
  const parts: Record<Part, unknown> = { LINES: n.stroke, RAMPS: n.linear || n.radial, LAYERS: fx || n.whole || n.matte || n.cut, IMAGES: n.image, FX: fx }
  return (Object.keys(parts) as Part[]).filter((part) => parts[part])
}

/** The smallest build for some files. */
export function buildFor(...files: Film['facts'][]): string {
  const parts = files.flatMap(partsOf)
  return Object.keys(BUILDS).find((name) => parts.every((part) => BUILDS[name]!.includes(part)))!
}
