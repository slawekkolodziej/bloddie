import { from, GONE, SHUT, to } from './inside-times.ts'
import { ease, type Key, type Point } from './lottie.ts'

export const MIDDLE: Point = [800, 800]
const ARC = 10
/**
 * Where the drop bursts, and how it gets back there from the middle: thrown, so that it lands from above. And how large it is
 * there, in percent. Only the page knows where its name is, so these are slots of the file.
 */
export const wayFrom = (place: Point, size: number): { at: Key[]; size: Key[] } => {
  const covered = from.fall, off = from.leave + GONE + 10, land = to.leave
  const arc = Array.from({ length: ARC }, (_, i): Key => {
    const k = i / ARC, [x, y] = [0, 1].map((n) => MIDDLE[n]! + (place[n]! - MIDDLE[n]!) * k) as Point
    return [off + (land - off) * k, [x, y - 4 * 330 * k * (1 - k)], ease.linear]
  })
  return {
    at: [[0, place, 'hold'], [covered, MIDDLE, 'hold'], ...arc, [land, place]],
    size: [[0, [size, size], 'hold'], [covered, [100, 100], 'hold'], [from.leave + SHUT, [100, 100], 'hold'], [off, [100, 100], ease.both], [land, [size, size]]],
  }
}
