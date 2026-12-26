/**
 * How the drop holds it, from the moment somebody pushes it down: it swells with each beat of its heart, sweats, and cannot
 * any more. The name does this (mark.ts), and so does the drop in front of the inside (inside.ts), so one can take over from
 * the other. `at` is always when it begins, and `end` how long it is seen.
 */
import { drop } from './bloddie.ts'
import { from, PUMP, to } from './inside-times.ts'
import { BONE, draw, ease, INK, type Key, layer, type Layer, type Point } from './lottie.ts'
import { HELD, HOLD } from './mark-times.ts'

if (to.charge - from.charge !== HELD) throw new Error('the drop in the name and the one inside do not hold it equally long')
const LONG = HOLD[1] - HOLD[0], ROUND = LONG - HELD
/** Pushed down, and what becomes of it with each beat, until it bursts. */
export const SIZES: Point[] = [[122, 70], [126, 74], [130, 80], [136, 88], [142, 97], [148, 108], [155, 120]]
export const FULL = SIZES.at(-1)!
/** First it looks up. Then it has eyes for others, shuts them, and opens them for the last time. */
const WORRY = 62, SHUT = 122, WIDE = 190

const moved = (at: number, end: number, keys: Key[]): Key[] => keys.filter(([t]) => t < end).map(([t, value, by]) => [t + at, value, by])
export const strain = (at: number, end = LONG) => ({
  /** About its feet. */
  size: moved(at, end, SIZES.flatMap(([x, y], i): Key[] => {
    const t = PUMP[i]!
    return i ? [[t, SIZES[i - 1]!, ease.out], [t + 5, [x * 1.06, y * 0.94], ease.soft], [t + 13, [x * 0.99, y * 1.03], ease.soft], [t + 19, [x, y], 'hold']] : [[0, [100, 100], ease.out], [6, [130, 60], ease.soft], [14, [x, y], 'hold']]
  })).filter(([t], i, all) => !i || t > all[i - 1]![0]),
  turn: moved(at, end, [[0, 0, 'hold'], ...Array.from({ length: (LONG - 98) / 2 }, (_, i): Key => { const t = 98 + i * 2; return [t, (i % 2 ? 1 : -1) * (t < 134 ? 0.5 : t < 172 ? 1 : 1.7), ease.linear] })]),
  eyesAt: moved(at, end, [[0, [2, 2], ease.out], [8, [2, 6], ease.soft], [WORRY, [2, -1], 'hold']]),
  eyes: moved(at, end, [[0, [100, 100], ease.out], [6, [110, 60], ease.soft], [16, [98, 126], ease.soft], [WORRY, [112, 136], 'hold'], [SHUT - 3, [112, 136], ease.in], [SHUT, [0, 0], 'hold'], [WIDE, [100, 60], ease.out], [WIDE + 6, [122, 128], 'hold']]),
  pupils: moved(at, end, [[0, [0, 0], ease.out], [18, [0, -4], 'hold'], [WORRY, [0, -4], ease.out], [WORRY + 5, [-5, 1], 'hold'], [WORRY + 22, [-5, 1], ease.out], [WORRY + 27, [5, 1], 'hold'], [WORRY + 44, [5, 1], ease.out], [WORRY + 49, [0, -2], 'hold'], [WIDE, [0, 0], 'hold']]),
})
/** What else it has on its face then. */
export const face = (who: string, at: number, end = LONG): Layer[] => [
  layer(`${who} shut`, { in: who, from: at + SHUT, to: at + WIDE }, draw('M-26 -6L-9 3L-26 11M30 -6L13 3L30 11', { stroke: INK, width: 5 })),
  layer(`${who} mouth`, { in: who, from: at + WORRY, to: at + end, at: [2, 26], size: [[at + WORRY, [30, 40], ease.soft], [at + SHUT, [100, 80], 'hold'], [at + WIDE, [125, 120]]] }, draw('M-13 0C-10 -6 -7 -6 -4 0C-2 5 2 5 4 0C7 -6 10 -6 13 0', { stroke: INK, width: 4 })),
]
/** Its sweat, around where it stands. What flies in the end does the same again after each `ROUND`. */
export const sweat = (at: number, [X, Y]: Point, on: { in?: string }, end = LONG): Layer[] => ([[66, -34, -70], [84, 38, -58], [129, 24, -92], [138, -46, -46]] as const).map(([first, x, y], i) => {
  const out = Math.sign(x) * (30 + i * 5), all = Array.from({ length: Math.ceil((LONG - first) / ROUND) }, (_, n) => at + first + n * ROUND)
  return layer(`sweat ${i}`, {
    ...on, from: at + first, to: at + end,
    at: { x: all.flatMap((t): Key[] => [[t, X + x, ease.linear], [t + 30, X + x + out, 'hold']]), y: all.flatMap((t): Key[] => [[t, Y + y, ease.rise], [t + 8, Y + y - 14, ease.fall], [t + 30, Y + 46, 'hold']]) },
    size: all.flatMap((t): Key[] => [[t, [0, 0], ease.out], [t + 5, [100, 100], 'hold'], [t + 26, [100, 100], ease.linear], [t + 30, [0, 0], 'hold']]),
  }, draw(drop(7.5), { fill: BONE }))
})
