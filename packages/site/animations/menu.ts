/** The menu on phones: blood runs down from the top of the screen, and what one can choose lies on it. Played backwards, it closes. */
import { DARK, draw, ease, hatch, type Key, layer, type Point, RED, scene, smooth } from './lottie.ts'

const [W, H] = [390, 400], END = 78
/** So far down it is closed in the end. */
const SHEET = 252
/** What runs ahead: where, how wide, how far below the rest in the end, and how many frames after the first one. */
const runs: [x: number, half: number, long: number, late: number][] = [
  [2, 12, 40, 4], [42, 9, 72, 1], [78, 7, 26, 8], [114, 13, 104, 0], [156, 8, 46, 6], [198, 7, 62, 9], [240, 12, 34, 2], [284, 9, 90, 4], [321, 7, 30, 8], [358, 11, 64, 1], [394, 9, 30, 6],
]
/** Thick as it is, it starts slowly, falls, and then only creeps on. */
const flow = (t: number) => { const x = Math.min(1, Math.max(0, t)); return x < 0.35 ? 1.35 * x * x / 0.35 * 0.55 : 0.26 + (1 - (1 - (x - 0.35) / 0.65) ** 2.4) * 0.74 }
const TOP = -12
const sheet = (t: number) => TOP + (SHEET - TOP) * flow((t + 1) / 38)
const tip = (t: number, [, , long, late]: (typeof runs)[number]) => TOP + (SHEET + long - TOP) * flow((t - late + 5) / 42) + Math.max(0, t - 44) * long * 0.0016
const front = (t: number) => {
  const high = sheet(t)
  const line: Point[] = [[-40, TOP - 20], [-40, high]]
  for (const run of runs) {
    const [x, half] = run, low = Math.max(high + 1, tip(t, run)), far = low - high, round = Math.min(half, far / 2)
    // Its neck is wide where it leaves the rest, and thinner than its end. A short one is only a wave.
    const wave = Math.max(0, 1 - far / (3.2 * half)), foot = half * (1.55 + 0.75 * wave), neck = half * (0.86 + 0.5 * wave), side = half * (1 - 0.28 * wave)
    line.push([x - foot, high], [x - neck, high + far * 0.3], [x - side, low - round], [x, low], [x + side, low - round], [x + neck, high + far * 0.3], [x + foot, high])
  }
  line.push([W + 40, high], [W + 40, TOP - 20])
  return smooth(line, true, 0.15)
}
const times = [0, 4, 8, 12, 16, 21, 27, 34, 43, 55, END - 1]
const body = times.map((t): Key<string> => [t, front(t), ease.linear])

export const menu = scene('menu', [W, H], END, [
  layer('blood', {}, draw(body, { fill: RED })),
  layer('shade', { from: 40, fade: [[40, 0, ease.linear], [62, 100]] }, draw(hatch(front(END - 1), { light: [-9, -8], gap: 8, edge: 3, only: ([x, y]) => y > SHEET - 34 && x > 0 && x < W }), { stroke: DARK, width: 2.2 })),
])
