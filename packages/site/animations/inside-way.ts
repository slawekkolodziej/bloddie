import { from, GONE, SMALL } from './inside-times.ts'
import { ease, type Key, type Point } from './lottie.ts'

export const MIDDLE: Point = [800, 800]
/**
 * How the drop gets from the name to the middle and back, with the size that it has there, in percent. Only the page knows
 * where its name is, so these are slots of the file.
 */
export const wayFrom = (place: Point, size: number): { at: Key[]; size: Key[] } => {
  const there: Point = [size, size], here: Point = [100, 100], on = from.charge, off = from.leave + GONE + 3
  return {
    at: [[0, place, 'hold'], [on, place, ease.both], [on + 96, MIDDLE, 'hold'], [off, MIDDLE, ease.both], [from.leave + SMALL - 2, place]],
    size: [[0, there, 'hold'], [on, there, ease.both], [on + 96, here, 'hold'], [off, here, ease.both], [from.leave + SMALL - 2, there]],
  }
}
