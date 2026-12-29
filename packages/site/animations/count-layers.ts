/**
 * How high the layers of the two tubes are. The page puts its labels where they begin, so both read it here. A layer has as much room in the tube
 * as its share of the files. The sediment lies in the round bottom, where a little is higher than between straight walls. For Lottie it is what
 * needs the full engine, and for Rive what doesn't work yet.
 */
import corpus from '../src/data/corpus.json' with { type: 'json' }

/** The liquid is from `FROM` to `FROM + HIGH` in the picture, and `HALF` to each side. Its bottom is a half circle. */
export const HALF = 78, FROM = 100, HIGH = 480
const all = 2 * HALF * (HIGH - HALF) + (Math.PI * HALF ** 2) / 2
/** How far the wall is from the middle, `h` above the bottom. */
export const wall = (h: number) => (h < HALF ? Math.sqrt(2 * HALF * h - h * h) : HALF)
/** The area below that. */
const area = (h: number) => (h < HALF ? HALF ** 2 * Math.acos(1 - h / HALF) - (HALF - h) * wall(h) : (Math.PI * HALF ** 2) / 2 + 2 * HALF * (h - HALF))
const layers = ({ files, css, engine, failed, refused }: typeof corpus.lottie) => {
  let sediment = 0
  while (area(sediment) < (all * (engine + failed + refused)) / files) sediment += 0.1
  return { css: (all * css) / files / (2 * HALF), sediment }
}
export type Layers = ReturnType<typeof layers>
export const tubes = { lottie: layers(corpus.lottie), rive: layers(corpus.rive) }
