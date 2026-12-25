/** What the eyepiece shows: red cells drift by, and a white one is on duty. */
import { BONE, circle, DARK, DEEP, draw, ease, group, hatch, INK, type Key, layer, type Layer, type Point, RED, scene, smooth } from './lottie.ts'

const SIZE = 640, R = 300, LOOP = 720

/** A red cell: thick at the rim and thin in the middle. */
const cell = (r: number, far: boolean) => far
  ? [draw(circle(r), { fill: DEEP }), draw(circle(r * 0.42, 0, 0), { fill: '#2c0810' })]
  : [draw(circle(r), { fill: RED }), draw(hatch(circle(r), { light: [-r * 0.36, -r * 0.3], edge: r * 0.09, gap: 9 }), { stroke: DARK, width: 3 }), draw(circle(r * 0.44), { fill: DARK }), draw(smooth([[-r * 0.3, r * 0.1], [0, r * 0.27], [r * 0.3, r * 0.1]]), { stroke: RED, width: 3 }), draw(smooth([[-r * 0.78, -r * 0.08], [-r * 0.66, -r * 0.42], [-r * 0.4, -r * 0.68]]), { stroke: BONE, width: 4 })]

/** It turns over while it drifts, so its width changes. */
const tumble = (times: number): Key[] => Array.from({ length: times * 2 + 1 }, (_, i): Key => [(LOOP / times / 2) * i, i % 2 ? [38, 100] : [100, 100], ease.soft])

/** A row of equal cells, each of which goes to where the next one was. */
const row = (name: string, count: number, y: number, r: number, far: boolean, slope: number, turns: number, phase: number): Layer[] => {
  const step = (SIZE + 2 * r + 40) / count, start = -r - 20
  return Array.from({ length: count + 1 }, (_, i) => {
    const x = start + (i - 1 + phase) * step, wave = (x: number): Point => [x, y + slope * (x - SIZE / 2) + Math.sin(((x - start) / step) * Math.PI * 2) * 9]
    const at = [0, 0.25, 0.5, 0.75, 1].map((k): Key => [k * LOOP, wave(x + k * step), ease.linear])
    return layer(`${name} ${i}`, { at, turn: [[0, -16, ease.soft], [LOOP / 2, 22, ease.soft], [LOOP, -16]] }, group({ size: tumble(turns) }, ...cell(r, far)))
  })
}

/** A round thing with soft bumps, each of which comes and goes on its own. */
const bumps = Array.from({ length: 10 }, (_, i) => {
  const a = (Math.PI * 2 * i) / 10, far = (k: number): Point => [Math.cos(a) * k, Math.sin(a) * k], r = 19 + (i % 3) * 4
  return draw(circle(r), { fill: BONE }, { at: [0, 1, 2, 3, 4, 5, 6].map((k): Key => [(LOOP / 6) * k, far(k % 6 ? 54 + 7 * Math.sin(k * 2.1 + i * 2.4) : 54 + 7 * Math.sin(i * 2.4)), ease.soft]) })
})

// The one that the white cell is after.
const spikes = Array.from({ length: 9 }, (_, i) => (Math.PI * 2 * i) / 9)
const flight: [number, number, number, number][] = [[0, 460, 236, 20], [70, 452, 246, 8], [110, 560, 190, -30], [170, 552, 200, -20], [215, 700, 150, -20]]
const back: [number, number, number, number][] = [[430, -60, 420, 10], [500, 120, 370, -20], [560, 128, 378, -10], [620, 300, 300, -30], [670, 296, 306, 0], [LOOP, 460, 236, 20]]
const germ = [...flight, ...back]

const hole = (() => { // The other way around, so that it is a hole.
  const k = R * 0.5523, c = 320
  return `M-10 -10H650V650H-10ZM${c} ${c - R}C${c - k} ${c - R} ${c - R} ${c - k} ${c - R} ${c}C${c - R} ${c + k} ${c - k} ${c + R} ${c} ${c + R}C${c + k} ${c + R} ${c + R} ${c + k} ${c + R} ${c}C${c + R} ${c - k} ${c + k} ${c - R} ${c} ${c - R}Z`
})()
const ticks = (n: number, from: number, to: number) => Array.from({ length: n }, (_, i) => { const a = (Math.PI * 2 * i) / n; return `M${320 + Math.cos(a) * from} ${320 + Math.sin(a) * from}L${320 + Math.cos(a) * to} ${320 + Math.sin(a) * to}` }).join('')
export const cells = scene('cells', [SIZE, SIZE], LOOP, [
  layer('field', {}, draw(circle(R, 320, 320), { fill: '#1a0509' })),
  ...row('far a', 3, 150, 38, true, -0.12, 1, 0.3),
  ...row('far b', 3, 300, 30, true, -0.12, 1, 0.8),
  ...row('far c', 3, 500, 42, true, -0.12, 1, 0.1),
  ...row('top', 2, 128, 60, false, -0.12, 2, 0.2),
  ...row('low', 2, 500, 74, false, -0.12, 1, 0.62),
  layer('germ', { at: germ.map(([t, x, y]): Key => [t, [x, y], t === 215 ? 'hold' : ease.both]), turn: germ.map(([t, , , a]): Key => [t, a, t === 215 ? 'hold' : ease.both]) },
    group({ turn: [[0, 0, ease.linear], [LOOP, 360]] },
      draw(spikes.map((a) => `M${Math.cos(a) * 16} ${Math.sin(a) * 16}L${Math.cos(a) * 29} ${Math.sin(a) * 29}`).join(''), { stroke: BONE, width: 3 }), draw(spikes.map((a) => circle(4.5, Math.cos(a) * 31, Math.sin(a) * 31)).join(''), { fill: BONE })),
    draw(circle(20), { fill: INK }), draw(circle(20), { stroke: BONE, width: 3 }), draw(circle(4.5, -7, -1, 5.5), { fill: BONE }), draw(circle(4.5, 7, -1, 5.5), { fill: BONE })),
  layer('white', { at: [[0, [250, 344], ease.soft], [90, [262, 326], ease.both], [190, [420, 268], ease.both], [330, [800, 130], 'hold'], [400, [-160, 480], ease.linear], [401, [-160, 480], ease.both], [610, [150, 386], ease.both], [LOOP, [250, 344]]], turn: [[0, -4, ease.soft], [180, 6, ease.soft], [401, -6, ease.soft], [600, 5, ease.soft], [LOOP, -4]] },
    ...bumps, draw(circle(60), { fill: BONE }),
    draw(hatch(circle(68), { light: [-20, -18], edge: 1, gap: 9 }), { stroke: '#c9b6aa', width: 3 })),
  layer('white eyes', { in: 'white', at: [[0, [16, -12], ease.soft], [200, [24, -18], ease.soft], [500, [20, -8], ease.soft], [LOOP, [16, -12]]], size: [[0, 100, 'hold'], [54, [100, 100], ease.in], [58, [106, 8], ease.out], [65, [100, 100], 'hold'], [560, [100, 100], ease.in], [564, [106, 8], ease.out], [571, [100, 100]]] },
    draw(circle(8, -16, 0, 10), { fill: INK }), draw(circle(8, 18, 0, 10), { fill: INK }), draw(circle(2.6, -13, -4), { fill: BONE }), draw(circle(2.6, 21, -4), { fill: BONE }),
    // It takes this seriously.
    draw('M-30 -20L-7 -13M32 -20L9 -13', { stroke: INK, width: 5 }), draw('M-8 24C-2 19 6 19 12 24', { stroke: INK, width: 4 })),
  ...row('near', 1, 392, 104, false, -0.12, 1, 0.86),
  layer('rim', {}, draw(hole, { fill: INK }), draw(circle(R, 320, 320), { stroke: BONE, width: 3 })),
  layer('scale', { pivot: [320, 320], at: [320, 320], turn: [[0, 0, ease.linear], [LOOP, 30]] }, draw(ticks(12, R - 6, R - 22), { stroke: BONE, width: 3 }), draw(ticks(60, R - 6, R - 13), { stroke: BONE, width: 1.5 })),
  layer('cross', {}, draw('M320 296V344M296 320H344', { stroke: BONE, width: 1.5 })),
])
