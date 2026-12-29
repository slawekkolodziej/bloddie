/**
 * How high the layers of the two tubes are. The page puts its labels where they begin, so both read it here. A layer has as much room in the tube
 * as its share of the files. The full engine lies in the round bottom, where a little is higher than between straight walls.
 * Rive has no full engine. The files that don't work yet are the room at the top that is still empty.
 */
import corpus from '../src/data/corpus.json' with { type: 'json' }

/** The liquid is from `FROM` to `FROM + HIGH` in the picture, and `HALF` to each side. Its bottom is a half circle. */
export const HALF = 78, FROM = 100, HIGH = 480
const all = 2 * HALF * (HIGH - HALF) + (Math.PI * HALF ** 2) / 2
/** The area of the lowest `h` of the half circle. */
const area = (h: number) => HALF ** 2 * Math.acos(1 - h / HALF) - (HALF - h) * Math.sqrt(2 * HALF * h - h * h)
const layers = ({ files, css, engine, failed, refused }: typeof corpus.lottie) => {
  let deep = 0
  while (area(deep) < (all * (engine + failed)) / files) deep += 0.1
  const straight = (it: number) => (all * it) / files / (2 * HALF)
  return { empty: straight(refused), css: straight(css), engine: deep }
}
export type Layers = ReturnType<typeof layers>
export const tubes = { lottie: layers(corpus.lottie), rive: layers(corpus.rive) }
