/** A platelet, the smallest one in blood, and glad to be here. Everything in it moves, turns or grows, and nothing changes its shape, so the build makes CSS of it. */
import { BONE, circle, draw, ease, hatch, INK, type Key, layer, type Point, RED, scene, smooth } from './lottie.ts'

const END = 360
/** Round, with a few soft bumps. */
const bumps = [70, 60, 72, 62, 68, 59, 71, 61, 69, 60]
const outline = smooth(bumps.map((r, i): Point => [Math.cos((Math.PI * 2 * i) / bumps.length + 0.2) * r, Math.sin((Math.PI * 2 * i) / bumps.length + 0.2) * r * 0.94]), true)
const blink = (...at: number[]): Key[] => [[0, [100, 100], 'hold'], ...at.flatMap((t): Key[] => [[t, [100, 100], ease.in], [t + 4, [112, 8], ease.out], [t + 11, [100, 100], 'hold']])]
/** It says hello twice, and then only floats. */
const wave: Key[] = [[0, 0, 'hold'], [60, 0, ease.soft], ...[0, 1, 2, 3].flatMap((n): Key[] => [[76 + n * 22, -84, ease.soft], [87 + n * 22, -40, ease.soft]]), [172, 0, 'hold']]
const arm = 'M0 0C14 4 26 12 30 24'

export const platelet = scene('platelet', [260, 260], END, [
  layer('shadow', { at: [130, 232], size: [[0, 100, ease.soft], [90, 84, ease.soft], [180, 100, ease.soft], [270, 84, ease.soft], [END, 100]] }, draw(circle(44, 0, 0, 5), { fill: BONE, alpha: 22 })),
  layer('one', { at: [[0, [130, 134], ease.soft], [90, [130, 114], ease.soft], [180, [130, 134], ease.soft], [270, [130, 114], ease.soft], [END, [130, 134]]], turn: [[0, -5, ease.soft], [180, 6, ease.soft], [END, -5]] }),
  layer('left arm', { in: 'one', at: [-56, 14], size: [-100, 100], turn: [[0, 4, ease.soft], [120, -8, ease.soft], [240, 6, ease.soft], [END, 4]] }, draw(arm, { stroke: BONE, width: 11 })),
  layer('right arm', { in: 'one', at: [56, 12], turn: wave }, draw(arm, { stroke: BONE, width: 11 })),
  layer('body', { in: 'one' }, draw(outline, { fill: BONE }), draw(hatch(outline, { light: [-16, -14], gap: 9, edge: 5 }), { stroke: '#cdbfb2', width: 3 })),
  layer('cheeks', { in: 'one' }, draw(circle(8, -36, 12, 5.5) + circle(8, 36, 12, 5.5), { fill: RED, alpha: 55 })),
  layer('eyes', { in: 'one', at: [0, -6], size: blink(40, 210, 222, 320) }, draw(circle(6.5, -19, 0, 9) + circle(6.5, 19, 0, 9), { fill: INK })),
  layer('smile', { in: 'one' }, draw('M-13 12C-7 24 7 24 13 12Z', { fill: INK })),
])
