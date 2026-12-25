/** The bottom of the page, where all of it ends up. */
import { body, pupil, white } from './bloddie.ts'
import { BONE, circle, DARK, draw, ease, type Key, layer, RED, scene } from './lottie.ts'

const [W, H] = [1440, 340], LOOP = 480
/** Wide enough to move by one wave and be the same again. */
const wave = (long: number, high: number, y: number) => {
  const n = Math.ceil(W / long) + 2
  let d = `M${-long} ${y}`
  for (let i = -1; i < n - 1; i++) d += `C${i * long + long * 0.32} ${y} ${i * long + long * 0.3} ${y - high} ${i * long + long * 0.55} ${y - high}C${i * long + long * 0.78} ${y - high} ${i * long + long * 0.74} ${y} ${(i + 1) * long} ${y}`
  return `${d}V${H + 30}H${-long}Z`
}
const lines = (long: number, y: number) => Array.from({ length: Math.ceil(W / long) + 2 }, (_, i) => [0, 1, 2].map((k) => `M${(i - 1) * long + long * (0.36 - k * 0.07)} ${y + 34 + k * 15}h${long * (0.34 - k * 0.05)}`).join('')).join('')
const going = (by: number): Key[] => [[0, [0, 0], ease.linear], [LOOP, [by, 0]]]
const bob: Key[] = [0, 1, 2, 3, 4].map((i): Key => [i * 120, [W / 2, i % 2 ? 184 : 204], ease.soft])
const ring = circle(78, 0, 0, 25)

export const flood = scene('flood', [W, H], LOOP, [
  layer('back', { at: going(240) }, draw(wave(240, 26, 214), { fill: DARK })),
  // Somebody has seen a film.
  layer('fin', { at: { x: [[0, 1180, ease.linear], [150, 1040, ease.soft], [240, 1010, ease.soft], [420, 1190, ease.linear], [LOOP, 1180]], y: [[0, 300, ease.soft], [60, 204, ease.soft], [170, 208, ease.soft], [232, 310, 'hold'], [LOOP, 300]] }, turn: [[0, -10, ease.soft], [120, 4, ease.soft], [232, -16]] },
    draw('M-46 60C-40 10 -20 -30 26 -52C14 -20 18 20 40 60Z', { fill: BONE }), draw('M-14 22L6 -10M-6 34L14 2M4 44L18 22', { stroke: '#c9b6aa', width: 3 })),
  layer('swimmer', { at: bob, turn: [[0, -5, ease.soft], [60, 4, ease.soft], [180, -4, ease.soft], [300, 5, ease.soft], [420, -4, ease.soft], [LOOP, -5]] }),
  layer('ring behind', { in: 'swimmer', at: [0, 10] }, draw(ring, { fill: '#c9b6aa' })),
  layer('drop', { in: 'swimmer', at: [0, -34], size: [[0, [92, 92], ease.soft], [60, [94, 90], ease.soft], [120, [92, 92], ease.soft], [180, [94, 90], ease.soft], [240, [92, 92], ease.soft], [300, [94, 90], ease.soft], [360, [92, 92], ease.soft], [420, [94, 90], ease.soft], [LOOP, [92, 92]]] }, ...body()),
  layer('eyes', { in: 'drop', at: [2, -4], size: [[0, 100, 'hold'], [90, [100, 100], ease.in], [94, [110, 8], ease.out], [101, [100, 100], 'hold'], [290, [100, 100], ease.in], [294, [110, 8], ease.out], [301, [100, 100]]] }, white(-15, 2), white(19, 2)),
  layer('pupils', { in: 'eyes', at: [[0, [0, 0], 'hold'], [40, [0, 0], ease.out], [48, [5, 1], 'hold'], [240, [5, 1], ease.out], [250, [0, 2], 'hold'], [330, [0, 2], ease.out], [338, [-5, 0], 'hold'], [440, [-5, 0], ease.out], [448, [0, 0]]] }, pupil(-15, 3), pupil(19, 3)),
  layer('ring', { in: 'swimmer', at: [0, 10] },
    draw('M-78 0C-78 34 78 34 78 0C78 -8 70 -14 58 -18C62 -14 62 -10 58 -7C40 6 -40 6 -58 -7C-62 -10 -62 -14 -58 -18C-70 -14 -78 -8 -78 0Z', { fill: BONE }),
    draw('M-50 3L-57 17M-20 8L-22.5 25M20 8L22.5 25M50 3L57 17', { stroke: RED, width: 11, cap: 'butt' })),
  layer('front', { at: going(-360) }, draw(wave(360, 34, 256), { fill: RED }), draw(lines(360, 256), { stroke: DARK, width: 3 })),
])
