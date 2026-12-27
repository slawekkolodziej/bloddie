/** Which parts of the rasterizer the builds of blood/reel have, from small to large. Each is there without state machines (`reel-`) and with them (`acts-`), see scripts/build-reel-wasm.sh. */
import type { Part } from '../tiny/parts.ts'

const rich: Part[] = ['PIXELS', 'LINES', 'RAMPS', 'LAYERS', 'BACKDROP']
export const SHAPES: Record<string, Part[]> = { shapes: ['PIXELS'], lines: ['PIXELS', 'LINES'], drawings: rich, all: [...rich, 'FX', 'SOFT'], pictures: [...rich, 'IMAGES', 'MESH'], full: [...rich, 'IMAGES', 'MESH', 'FX', 'SOFT'] }
/** Instead of these, for a canvas that the browser draws. */
export const SHEET = 'sheet'

/** Gzip budgets for the core reader, without the extra operations of prog.
 * The two columns are for loops and state machines. */
export const CORE: Record<string, [number, number]> = {
  shapes: [31.5, 44.5], lines: [35.5, 48.5], drawings: [42.5, 55.5], pictures: [50, 63],
}
