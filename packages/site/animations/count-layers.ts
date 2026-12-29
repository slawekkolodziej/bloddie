/**
 * How high the layers of the two tubes are. The page puts its labels where they begin, so both read it here. A layer has as much room in the tube
 * as its share of the files. The sediment lies in the round bottom, where a little is higher than between straight walls. For Lottie it is what
 * stays as it is, and for Rive what doesn't work yet.
 */
import corpus from '../src/data/corpus.json' with { type: 'json' }

/** The liquid is from `FROM` to `FROM + HIGH` in the picture, and `HALF` to each side. Its bottom is a half circle. */
export const HALF = 78, FROM = 100, HIGH = 480
const all = 2 * HALF * (HIGH - HALF) + (Math.PI * HALF ** 2) / 2
/** How far the wall of a round tube is from its middle, `h` above the bottom. */
export const wall = (h: number, half = HALF) => (h < half ? Math.sqrt(2 * half * h - h * h) : half)
/** The area below that. */
export const area = (h: number, half = HALF) => (h < half ? half ** 2 * Math.acos(1 - h / half) - (half - h) * wall(h, half) : (Math.PI * half ** 2) / 2 + 2 * half * (h - half))
/** How high so much of it stands. */
export const level = (much: number, half = HALF) => {
  let h = 0
  while (area(h, half) < much) h += 0.1
  return h
}
const layers = ({ files, css, engine, failed, refused }: typeof corpus.lottie) => {
  return { css: (all * css) / files / (2 * HALF), sediment: level((all * (engine + failed + refused)) / files) }
}
export type Layers = ReturnType<typeof layers>
export const tubes = { lottie: layers(corpus.lottie), rive: layers(corpus.rive) }
