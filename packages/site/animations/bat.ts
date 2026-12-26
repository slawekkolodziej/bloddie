/** Hangs around at the end of the list, asleep, mostly. */
import { BONE, circle, DARK, draw, ease, hatch, INK, type Key, layer, RED, scene } from './lottie.ts'

const LOOP = 480
const swing: Key[] = [[0, -5, ease.soft], [120, 5, ease.soft], [240, -5, ease.soft], [306, 1, ease.soft], [360, 4, ease.soft], [420, 1, ease.soft], [LOOP, -5]]
/** How far the wings are open, in degrees. `part`: of what the arms do. */
const open = (side: number, part = 1): Key[] => ([[0, 0, ease.soft], [120, 2, ease.soft], [240, 0, ease.soft], [292, 0, ease.both], [318, 40, ease.over], [332, 35, ease.soft], [390, 37, ease.both], [414, -1, ease.soft], [430, 0]] as Key<number>[]).map(([t, by, how]): Key => [t, side * part * by, how])
/** Drawn for the right side of the picture, from the shoulder. */
const sided = (side: number, d: string) => (side > 0 ? d : d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => `${-x} ${y}`))
const SHOULDER = [23, 124] as const
// Up the arm to the wrist, around it, and back over the tips of the fingers.
const wing = 'M4 16C22 10 34 -10 35 -36C35 -62 28 -84 17 -98C10 -95 2 -96 -7 -102C-6 -95 -8 -86 -16 -83C-11 -74 -11 -64 -16 -52C-12 -36 -13 -14 -8 0C-5 8 -1 13 4 16Z'
const fingers = 'M17 -89C10 -88 0 -85 -8 -79M18 -88C12 -76 2 -62 -9 -51M20 -87C31 -56 28 -22 6 0'
/** The skin between the arm and the leg, which only shows when they are apart. */
const web = 'M0 6L-38 -84C-28 -70 -4 -64 15 -81L26 -40Z'

export const bat = scene('bat', [260, 260], LOOP, [
  layer('all', { at: [130, 8], turn: swing }, draw('M-10 1V26M10 1V26', { stroke: DARK, width: 7 }), draw('M-15 -5L-10 2L-5 -5M5 -5L10 2L15 -5', { stroke: DARK, width: 4 })),
  layer('ears', { in: 'all', at: [0, 176], turn: [[0, 0, 'hold'], [268, 0, ease.out], [274, -7, ease.soft], [282, 5, ease.soft], [290, 0]] },
    draw('M-33 0C-36 16 -37 32 -36 48C-26 40 -14 32 -4 28L-6 10Z', { fill: DARK }), draw('M33 0C36 16 37 32 36 48C26 40 14 32 4 28L6 10Z', { fill: DARK })),
  ...[-1, 1].map((side) => layer(`web ${side}`, { in: 'all', at: [side * SHOULDER[0], SHOULDER[1]], turn: open(side, 0.5) }, draw(sided(side, web), { fill: DARK }))),
  layer('body', { in: 'all', at: [0, 82] }, draw('M-14 -57C-6 -62 6 -62 14 -57C32 -42 38 36 26 70H-26C-38 36 -32 -42 -14 -57Z', { fill: RED }), draw('M-8 -22L0 -14L8 -22M-8 0L0 8L8 0M-8 22L0 30L8 22', { stroke: DARK, width: 3 })),
  ...[-1, 1].map((side) => layer(`wing ${side}`, { in: 'all', at: [side * SHOULDER[0], SHOULDER[1]], turn: open(side) },
    draw(sided(side, 'M11 -94C11 -103 17 -109 25 -108C21 -104 21 -99 22 -92Z'), { fill: BONE }), draw(sided(side, wing), { fill: DARK }), draw(sided(side, fingers), { stroke: RED, width: 3 }))),
  layer('head', { in: 'all', at: [0, 160], turn: [[0, 0, ease.soft], [240, 0, ease.soft], [310, 5, ease.soft], [390, 5, ease.both], [430, 0]] }, draw(circle(37, 0, 0, 33), { fill: RED }), draw(hatch(circle(37, 0, 0, 33), { light: [-13, 10], angle: 45, edge: 4, only: ([, y]) => y > -6 }), { stroke: DARK, width: 3 })),
  layer('nose', { in: 'head' }, draw('M-5 -9H5L0 -3Z', { fill: DARK }), draw('M-13 -16C-6 -21 6 -21 13 -16', { stroke: INK, width: 3 }), draw('M-9 -18L-6.5 -27L-3 -19.6ZM9 -18L6.5 -27L3 -19.6Z', { fill: BONE })),
  // One of them is always asleep.
  layer('asleep', { in: 'head' }, draw('M-23 5C-19 0 -12 0 -8 5', { stroke: INK, width: 3 })),
  layer('lid', { in: 'head', fade: [[0, 100, 'hold'], [262, 0, 'hold'], [404, 100, 'hold']] }, draw('M8 5C12 0 19 0 23 5', { stroke: INK, width: 3 })),
  layer('eye', { in: 'head', at: [15, 5], size: [[0, [100, 0], 'hold'], [260, [100, 0], ease.out], [268, [100, 60], 'hold'], [312, [100, 60], ease.out], [320, [112, 112], ease.soft], [330, [100, 100], 'hold'], [398, [100, 100], ease.in], [406, [100, 0]]] }, draw(circle(10, 0, 0, 11), { fill: BONE })),
  layer('pupil', { in: 'eye', at: [[260, [-3, 0], 'hold'], [290, [-3, 0], ease.out], [297, [4, 0], 'hold'], [340, [4, 0], ease.out], [348, [0, -2]]] }, draw(circle(4.6, 0, 0, 5.4), { fill: INK })),
])
