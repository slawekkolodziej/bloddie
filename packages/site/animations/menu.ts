/** The menu on phones: three lines, and what is pressed flat below them runs out of the corner. What one can choose lies on it. Played backwards, it closes. */
import { BONE, circle, DARK, draw, ease, hatch, type Key, layer, type Point, RED, scene, smooth } from './lottie.ts'

const [W, H] = [320, 300], END = 44, COUNT = 32
const [bx, by]: Point = [293, 29]
/** Almost a box, with an edge that nobody has drawn with a ruler. */
const flat = Array.from({ length: COUNT }, (_, i): Point => {
  const angle = (i / COUNT) * 2 * Math.PI, [c, s] = [Math.cos(angle), Math.sin(angle)], round = (Math.abs(c) ** 8 + Math.abs(s) ** 8) ** (-1 / 8)
  const rough = 1 + 0.022 * Math.sin(i * 2.4) + 0.016 * Math.sin(i * 1.3 + 1)
  return [159 + 149 * c * round * rough, 129 + 121 * s * round * rough]
})
/** It runs about as far in each direction, most of all away from the corner, as a drop that is pressed flat, and stops where its edge is. */
const run = (far: number) => smooth(flat.map(([x, y]): Point => {
  const [dx, dy] = [x - bx, y - by], all = Math.hypot(dx, dy), angle = Math.atan2(dy, dx) - 0.75 * Math.PI, here = far * (1 + 0.12 * Math.cos(angle * 2) + 0.035 * Math.sin(angle * 9))
  // Not at once, or one sees a circle in a box.
  const k = (all * here) / (all ** 4 + here ** 4) ** 0.25 / all
  return [bx + dx * k, by + dy * k]
}), true)
const settled = (k: number) => smooth(flat.map(([x, y]): Point => [bx + (x - bx) * k, by + (y - by) * k]), true)
const body: Key<string>[] = [
  [0, run(0.1), ease.linear], [3, run(26), ease.linear], [6, run(84), ease.linear], [9, run(158), ease.linear], [12, run(232), ease.linear], [16, run(330), ease.linear],
  [21, settled(1.012), ease.soft], [28, settled(0.99), ease.soft], [35, settled(1)],
]
/** Three lines, and then a cross. */
const line = (n: number) => layer(`line ${n}`, {
  at: [[0, [bx, by + n * 7], ease.both], [14, [bx, by]]], turn: [[4, 0, ease.both], [20, n * 45]], ...(n ? {} : { size: [[0, [100, 100], ease.both], [9, [0, 100]]] as Key[] }),
}, draw('M-10 0H10', { stroke: BONE, width: 3 }))
/** What runs down from its edge. */
const drips: [x: number, long: number, wide: number][] = [[58, 28, 9], [76, 13, 7], [214, 20, 8]]
const splashes: [x: number, y: number, r: number][] = [[10, 268, 4], [128, 275, 3.6], [262, 274, 4.6]]

export const menu = scene('menu', [W, H], END, [
  ...drips.map(([x, long, wide], i) => layer(`drip ${i}`, { from: 19 }, draw(`M${x} 226V${240 + long}`, { stroke: RED, width: wide, trim: { from: 0, to: [[19, 0, ease.out], [END - 1, 100]] } }))),
  ...splashes.map(([x, y, r], i) => layer(`splash ${i}`, { from: 13, at: [[13, [bx + (x - bx) * 0.8, by + (y - by) * 0.8], ease.out], [27, [x, y]]] }, draw(circle(r), { fill: RED }))),
  layer('body', { from: 0.5 }, draw(body, { fill: RED })),
  layer('shade', { from: 26, fade: [[26, 0, ease.linear], [37, 100]] }, draw(hatch(settled(1), { light: [-13, -11], gap: 9 }), { stroke: DARK, width: 2.4 })),
  ...[-1, 0, 1].map(line),
])
