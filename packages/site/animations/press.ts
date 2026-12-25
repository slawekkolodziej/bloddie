/** What a build does: a large file goes in, a stamp comes down, and something small walks out. */
import { body, pupil, white } from './bloddie.ts'
import { BONE, box, circle, DARK, draw, ease, hatch, INK, type Key, layer, RED, scene } from './lottie.ts'

const BELT = 300, LOOP = 360, PRESS = 320, SLAM = 132
const paper = 'M-52 -132H24L52 -104V0H-52Z'
const roller = (x: number) => layer(`roller ${x}`, { at: [x, BELT + 26], turn: [[0, 0, 'hold'], ...rolling(360)] }, draw(circle(17), { stroke: BONE, width: 3 }), draw('M-8 0H8', { stroke: BONE, width: 3 }))
/** The belt runs, stops under the stamp, and runs on. */
const rolling = (by: number): Key[] => [[0, 0, ease.both], [84, by, 'hold'], [206, by, ease.both], [276, by * 1.8, 'hold'], [LOOP, by * 2]]
const shake: Key[] = [[SLAM, [0, 0], ease.out], [SLAM + 3, [0, 7], ease.soft], [SLAM + 8, [0, -4], ease.soft], [SLAM + 14, [0, 2], ease.soft], [SLAM + 21, [0, 0]]]
const stamp: Key[] = [[88, [PRESS, 92], ease.both], [112, [PRESS, 70], ease.in], [SLAM, [PRESS, BELT - 14], 'hold'], [SLAM + 36, [PRESS, BELT - 14], ease.both], [SLAM + 78, [PRESS, 98], ease.soft], [SLAM + 96, [PRESS, 92]]]
const out = 206

export const press = scene('press', [640, 360], LOOP, [
  layer('all', { at: shake }),
  layer('frame', { in: 'all' },
    draw(`M${PRESS - 104} ${BELT + 6}V34H${PRESS + 104}V${BELT + 6}`, { stroke: DARK, width: 14 }),
    draw(box(236, 26, 8, PRESS, 30), { fill: RED }), draw(hatch(box(236, 26, 8), { light: [-240, -9], edge: 3 }), { stroke: DARK, width: 3 }, { at: [PRESS, 30] })),
  layer('file', {
    in: 'all', to: SLAM + 1,
    at: [[0, [-70, BELT], ease.both], [84, [PRESS, BELT]]], turn: [[0, 0, ease.soft], [30, -5, ease.soft], [70, -3, ease.soft], [88, 5, ease.soft], [100, -2, ease.soft], [110, 0]],
    size: [[SLAM - 6, [100, 100], ease.linear], [SLAM, [118, 9]]],
  },
    draw(paper, { fill: BONE }), draw('M24 -132V-104H52Z', { fill: '#cdbfb2' }),
    draw('M-14 -92C-24 -92 -20 -78 -22 -74C-23 -71 -28 -70 -28 -70C-28 -70 -23 -69 -22 -66C-20 -62 -24 -48 -14 -48M10 -92C20 -92 16 -78 18 -74C19 -71 24 -70 24 -70C24 -70 19 -69 18 -66C16 -62 20 -48 10 -48', { stroke: INK, width: 5 }),
    draw('M-34 -30H34M-34 -17H12', { stroke: '#cdbfb2', width: 5 })),
  layer('belt', { in: 'all' }, draw(`M-20 ${BELT + 3}H660`, { stroke: BONE, width: 3 }), draw(`M-20 ${BELT + 49}H660`, { stroke: BONE, width: 3 })),
  ...[40, 152, 264, 376, 488, 600].map((x) => ({ ...roller(x), in: 'all' })),
  layer('drop', {
    in: 'all', from: SLAM, pivot: [0, 50],
    at: [[SLAM, [PRESS, BELT], 'hold'], [out, [PRESS, BELT], ease.both], [out + 70, [PRESS + 192, BELT], 'hold'], [292, [PRESS + 192, BELT], ease.rise], [308, [PRESS + 262, BELT - 66], ease.fall], [326, [PRESS + 348, BELT - 20]]],
    size: [[SLAM, [92, 8], 'hold'], [SLAM + 36, [92, 8], ease.out], [SLAM + 50, [45, 78], ease.soft], [SLAM + 62, [70, 53], ease.soft], [SLAM + 74, [60, 65], ease.soft], [SLAM + 86, [63, 63], 'hold'], [280, [63, 63], ease.soft], [290, [76, 47], ease.out], [297, [54, 76], ease.soft], [312, [63, 63]]],
  }, ...body()),
  layer('eyes', { in: 'drop', from: SLAM, at: [2, 2], size: [[SLAM + 36, [100, 8], 'hold'], [SLAM + 66, [100, 8], ease.out], [SLAM + 74, [104, 104], ease.soft], [SLAM + 82, [100, 100], 'hold'], [236, [100, 100], ease.in], [240, [110, 8], ease.out], [247, [100, 100]]] }, white(-15, 2, 12), white(19, 2, 12)),
  layer('pupils', { in: 'eyes', from: SLAM, at: [[SLAM + 74, [-5, 0], 'hold'], [SLAM + 88, [-5, 0], ease.out], [SLAM + 94, [5, 0], 'hold'], [282, [5, 0], ease.out], [288, [4, 5]]] }, pupil(-15, 3), pupil(19, 3)),
  layer('stamp', { in: 'all', at: stamp },
    draw(box(22, 240, 0, 0, -128), { fill: DARK }), draw(box(150, 30, 6), { fill: RED }), draw(hatch(box(150, 30, 6), { light: [-150, -10], edge: 3 }), { stroke: DARK, width: 3 }), draw(box(170, 12, 4, 0, 14), { fill: DARK })),
  // Dust, or what is left of the whitespace.
  ...[-1, -0.6, 0.6, 1].map((side, i) => layer(`puff ${i}`, {
    in: 'all', from: SLAM, to: SLAM + 40,
    at: [[SLAM, [PRESS + side * 74, BELT - 8], ease.out], [SLAM + 40, [PRESS + side * (142 + (i % 2) * 14), BELT - 14 - (1 - Math.abs(side)) * 90]]],
    size: [[SLAM, 30, ease.out], [SLAM + 10, 100, ease.soft], [SLAM + 40, 0]],
  }, draw(circle(9), { fill: BONE }))),
])
