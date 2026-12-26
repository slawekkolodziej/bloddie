/** Hangs around at the end of the list, asleep, mostly. */
import { BONE, circle, DARK, draw, ease, hatch, INK, type Key, layer, RED, scene } from './lottie.ts'

const LOOP = 480
const swing: Key[] = [[0, -5, ease.soft], [120, 5, ease.soft], [240, -5, ease.soft], [306, 1, ease.soft], [360, 4, ease.soft], [420, 1, ease.soft], [LOOP, -5]]
const open = (side: number): Key[] => [[0, side * 0, ease.soft], [120, side * -3, ease.soft], [240, 0, ease.soft], [292, 0, ease.both], [318, side * -34, ease.over], [332, side * -28, ease.soft], [390, side * -30, ease.both], [414, side * 3, ease.soft], [430, 0]]

export const bat = scene('bat', [260, 260], LOOP, [
  layer('all', { at: [130, 8], turn: swing }, draw('M-10 -2V26M10 -2V26', { stroke: DARK, width: 7 })),
  layer('ears', { in: 'all', at: [0, 176], turn: [[0, 0, 'hold'], [268, 0, ease.out], [274, -7, ease.soft], [282, 5, ease.soft], [290, 0]] },
    draw('M-33 0C-36 16 -37 32 -36 48C-26 40 -14 32 -4 28L-6 10Z', { fill: DARK }), draw('M33 0C36 16 37 32 36 48C26 40 14 32 4 28L6 10Z', { fill: DARK })),
  layer('body', { in: 'all', at: [0, 82] }, draw('M-24 -58C-10 -66 10 -66 24 -58C40 -30 42 30 30 70H-30C-42 30 -40 -30 -24 -58Z', { fill: RED }), draw('M-8 -22L0 -14L8 -22M-8 0L0 8L8 0M-8 22L0 30L8 22', { stroke: DARK, width: 3 })),
  layer('head', { in: 'all', at: [0, 160], turn: [[0, 0, ease.soft], [240, 0, ease.soft], [310, 5, ease.soft], [390, 5, ease.both], [430, 0]] }, draw(circle(37, 0, 0, 33), { fill: RED }), draw(hatch(circle(37, 0, 0, 33), { light: [-13, 10], angle: 45, edge: 4, only: ([, y]) => y > -6 }), { stroke: DARK, width: 3 })),
  layer('nose', { in: 'head' }, draw('M-5 -9H5L0 -3Z', { fill: DARK }), draw('M-13 -16C-6 -21 6 -21 13 -16', { stroke: INK, width: 3 }), draw('M-9 -18L-6.5 -27L-3 -19.6ZM9 -18L6.5 -27L3 -19.6Z', { fill: BONE })),
  // One of them is always asleep.
  layer('asleep', { in: 'head' }, draw('M-23 5C-19 0 -12 0 -8 5', { stroke: INK, width: 3 })),
  layer('lid', { in: 'head', fade: [[0, 100, 'hold'], [262, 0, 'hold'], [404, 100, 'hold']] }, draw('M8 5C12 0 19 0 23 5', { stroke: INK, width: 3 })),
  layer('eye', { in: 'head', at: [15, 5], size: [[0, [100, 0], 'hold'], [260, [100, 0], ease.out], [268, [100, 60], 'hold'], [312, [100, 60], ease.out], [320, [112, 112], ease.soft], [330, [100, 100], 'hold'], [398, [100, 100], ease.in], [406, [100, 0]]] }, draw(circle(10, 0, 0, 11), { fill: BONE })),
  layer('pupil', { in: 'eye', at: [[260, [-3, 0], 'hold'], [290, [-3, 0], ease.out], [297, [4, 0], 'hold'], [340, [4, 0], ease.out], [348, [0, -2]]] }, draw(circle(4.6, 0, 0, 5.4), { fill: INK })),
  ...[-1, 1].map((side) => layer(`wing ${side}`, { in: 'all', at: [side * 22, 26], turn: open(side) },
    draw(side > 0 ? 'M-8 -4C26 -2 44 24 46 62C47 92 34 116 12 134C8 122 0 114 -14 110C-22 104 -20 30 -8 -4Z' : 'M8 -4C-26 -2 -44 24 -46 62C-47 92 -34 116 -12 134C-8 122 0 114 14 110C22 104 20 30 8 -4Z', { fill: DARK }),
    draw(side > 0 ? 'M-4 2C14 30 22 72 12 122M4 0C30 26 38 60 34 96' : 'M4 2C-14 30 -22 72 -12 122M-4 0C-30 26 -38 60 -34 96', { stroke: RED, width: 3 }))),
])
