/**
 * The menu on phones: a drop lands on the button, and a cover glass presses it flat, as for a microscope. What one can choose lies on it. Played
 * backwards, it closes. The picture hangs at the top right corner of the window, and the button is at `MIDDLE`.
 */
import { pupil, white } from './bloddie.ts'
import { MENU_OPEN as OPEN, MENU_END as END } from './menu-times.ts'
import { BONE, box, circle, DARK, draw, ease, hatch, INK, type Key, layer, luck, type Point, RED, scene, smooth } from './lottie.ts'

const SIZE: Point = [640, 480], MIDDLE: Point = [610, 27], LAST = END - OPEN

/** Straight from one of these to the next. */
const along = (keys: Point[]) => (t: number) => {
  const i = keys.findIndex(([at]) => at > t)
  if (i < 1) return keys[i < 0 ? keys.length - 1 : 0]![1]
  const [a, from] = keys[i - 1]!, [b, to] = keys[i]!
  return from + ((to - from) * (t - a)) / (b - a)
}
/** It lands, holds together for a moment, and gives way. */
const reach = along([[0, 0], [5, 24], [10, 29], [14, 74], [19, 176], [25, 268], [32, 322], [40, 339], [48, 334], [OPEN, 336]])
const N = 18, any = luck(11), sides = Array.from({ length: N }, () => ({ late: any() * 3.2, uneven: (any() - 0.5) * 0.1, phase: any() * 6 }))
/** Its edge is never quite round, and while it is open it goes on moving a little. */
const edge = (t: number, less = 0) => smooth(sides.map(({ late, uneven, phase }, i): Point => {
  const a = (Math.PI * 2 * i) / N, open = t > OPEN ? Math.sin(((t - OPEN) / LAST) * Math.PI * 4 + phase) - Math.sin(phase) : 0
  const r = Math.max(0, reach(t < OPEN ? Math.max(0, t - late * Math.max(0, Math.min(1, (t - 9) / 10))) : t) * (1 + uneven) + open * 4 - less * Math.min(1, t / 16))
  return [MIDDLE[0] + Math.cos(a) * r, MIDDLE[1] + Math.sin(a) * r]
}), true)
const times = [0, 5, 10, 14, 19, 25, 32, 40, 48, OPEN, ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => OPEN + (LAST / 8) * i)]
const moves = (less = 0) => times.map((t): Key<string> => [t, edge(t, less), t < OPEN ? ease.linear : ease.soft])

/** Something in it: there once the edge has come by. */
const from = ([x, y]: Point) => {
  const far = Math.hypot(x - MIDDLE[0], y - MIDDLE[1]) + 26
  return Array.from({ length: OPEN }, (_, t) => t).find((t) => reach(t) > far) ?? 34
}
const swims = (name: string, at: Point, by: Point, ...of: ReturnType<typeof draw>[]) => {
  const t = from(at), [x, y] = at
  return layer(name, { from: t, at: [[t, [x + (MIDDLE[0] - x) * 0.18, y + (MIDDLE[1] - y) * 0.18], ease.out], [OPEN, at, ease.soft], [OPEN + LAST / 2, [x + by[0], y + by[1]], ease.soft], [END, at]], size: [[t, 0, ease.out], [t + 14, 112, ease.soft], [t + 24, 100]] }, ...of)
}
const bubble = (r: number) => [draw(circle(r), { fill: INK }), draw(circle(r), { stroke: BONE, width: 2.5 }), draw(smooth([[-r * 0.55, r * 0.05], [-r * 0.42, -r * 0.36], [-r * 0.05, -r * 0.56]]), { stroke: BONE, width: 2.5 })]
const cell = (r: number) => [draw(circle(r), { fill: DARK }), draw(circle(r * 0.45), { fill: RED })]
/** Each line of it alone: as one picture it would need the larger player. */
const fades = (to: number): Key[] => [[6, 0, ease.linear], [16, to]]
/** The glass on top, a little askew. */
const glass = box(724, 716, 10)

export const menu = scene('menu', SIZE, END + 1, [
  layer('edge', {}, draw(moves(), { fill: DARK })),
  layer('sample', {}, draw(moves(8), { fill: RED })),
  swims('cell a', [338, 84], [5, 8], ...cell(24)),
  swims('cell b', [392, 158], [-6, 6], ...cell(17)),
  swims('cell c', [566, 306], [7, -4], ...cell(20)),
  swims('bubble a', [326, 148], [4, -7], ...bubble(11)),
  swims('bubble b', [386, 48], [-5, 3], ...bubble(7)),
  swims('bubble c', [500, 284], [4, 5], ...bubble(8)),
  // The one that lives here.
  swims('one', [440, 226], [4, -5], draw(circle(35), { fill: DARK }), draw(hatch(circle(35), { light: [-12, -10], gap: 8, edge: 4 }), { stroke: RED, width: 3 })),
  layer('eyes', { in: 'one', from: from([440, 226]), size: [[OPEN + 90, [100, 100], ease.in], [OPEN + 94, [108, 8], ease.out], [OPEN + 101, [100, 100], 'hold'], [OPEN + 250, [100, 100], ease.in], [OPEN + 254, [108, 8], ease.out], [OPEN + 261, [100, 100]]], at: [0, -5] }, white(-11, 0, 9), white(13, 0, 9)),
  // It reads along.
  layer('pupils', { in: 'eyes', from: from([440, 226]), at: [[OPEN, [4, -4], 'hold'], [OPEN + 120, [4, -4], ease.out], [OPEN + 128, [4, 3], 'hold'], [OPEN + 300, [4, 3], ease.out], [OPEN + 308, [4, -4]]] }, pupil(-11, 0, 4.5), pupil(13, 0, 4.5)),
  layer('smile', { in: 'one', from: from([440, 226]) }, draw('M-8 14C-4 20 6 20 10 14', { stroke: BONE, width: 3.5 })),
  layer('glass', { at: [MIDDLE[0] + 6, MIDDLE[1] + 4], from: 6, turn: [[6, -9, ease.out], [34, -3.5]], size: [[6, 128, ease.out], [32, 98.6, ease.soft], [42, 100]] },
    draw(glass, { fill: BONE, alpha: fades(6) }), draw(glass, { stroke: BONE, width: 2.5, alpha: fades(70) }), draw('M-334 304L-308 278M-334 330L-282 278', { stroke: BONE, width: 2.5, alpha: fades(70) })),
])
