/**
 * The blood count: a tube that has settled into layers, as blood does in a centrifuge. CSS is light and on top, compiled files are most of it, and
 * the few files that need the full engine are the sediment. Now and then somebody shakes it, and it settles again.
 */
import { pupil, white } from './bloddie.ts'
import { FROM, HALF, HIGH, layers } from './count-layers.ts'
import { BONE, box, circle, DARK, draw, ease, hatch, INK, type Key, layer, luck, RED, scene } from './lottie.ts'

const LOOP = 660, SHAKE = 330, MIXED = 392, DONE = 590
/** Darker than anything else in the tube, as it lies on red. */
const SEDIMENT = '#5c0c1c'
const css = FROM + layers.css, BOTTOM = FROM + HIGH, engine = BOTTOM - layers.engine
const cut = (top: number, bottom: number) => `M${-HALF} ${top}H${HALF}V${bottom}H${-HALF}Z`
const liquid = `M${-HALF} ${FROM}H${HALF}V${FROM + HIGH - HALF}C${HALF} ${FROM + HIGH - 35} 43 ${FROM + HIGH} 0 ${FROM + HIGH}C-43 ${FROM + HIGH} ${-HALF} ${FROM + HIGH - 35} ${-HALF} ${FROM + HIGH - HALF}Z`
/** A layer thins out while it is shaken, and comes back from the top. */
const settles = (top: number, bottom: number): Key<string>[] => [[0, cut(top, bottom), 'hold'], [SHAKE + 14, cut(top, bottom), ease.in], [MIXED - 14, cut(FROM, FROM + 0.4), 'hold'], [MIXED + 50, cut(FROM, FROM + 0.4), ease.soft], [DONE - 20, cut(top, bottom)]]

const any = luck(23)
/** The sediment, so high: grains on top, and the round bottom of the tube below. */
const grains = [0, 3, 1, 4, 2, 5, 1.5, 4, 0.5, 3, 0]
const sediment = (h: number) => {
  const wide = Math.sqrt(2 * HALF * h - h * h), turn = Math.asin(wide / HALF), k = Math.min(1, h / layers.engine)
  const top = grains.map((it, i) => [-wide + (2 * wide * i) / (grains.length - 1), BOTTOM - h - it * k])
  const round = Array.from({ length: 13 }, (_, i) => { const a = turn * (1 - (2 * (i + 1)) / 14); return [Math.sin(a) * HALF, BOTTOM - HALF + Math.cos(a) * HALF] })
  return `M${[...top, ...round].map((it) => it.map((n) => n!.toFixed(2)).join(' ')).join('L')}Z`
}
/** What the layers are made of, on its way through the red. */
const speck = (n: number, look: string, home: () => number, r: number, half = HALF - 14) => layer(`${look} ${n}`, { from: SHAKE + 14, to: DONE },
  draw(circle(r * (0.7 + any() * 0.6)), { fill: look }, (() => {
    const x = (any() * 2 - 1) * half, start = home(), far = FROM + 60 + any() * (HIGH - 120), side = (any() * 2 - 1) * (HALF - 14), t = any() * 50
    return { at: [[SHAKE + 16, [x, start], ease.both], [MIXED - 14, [side, far], ease.soft], [MIXED + 10 + t, [side * 0.8, far + 12], ease.both], [DONE - 70 + t, [x, start]]] satisfies Key[], size: [[SHAKE + 14, 0, ease.out], [SHAKE + 30, 100, 'hold'], [DONE - 74 + t, 100, ease.in], [DONE - 58 + t, 0]] satisfies Key[] }
  })()))
const specks = [
  ...Array.from({ length: 34 }, (_, i) => speck(i, BONE, () => FROM + 12 + any() * (css - FROM - 24), 8)),
  ...Array.from({ length: 6 }, (_, i) => speck(i, SEDIMENT, () => BOTTOM - layers.engine / 2, 9, 34)),
]
/** They shut their eyes while it is shaken. */
const lids = (...at: number[]): Key[] => [[0, [100, 100], 'hold'], ...at.flatMap((t): Key[] => [[t, [100, 100], ease.in], [t + 4, [110, 8], ease.out], [t + 11, [100, 100], 'hold']])]
const away = (back: number): Key[] => [[0, 100, 'hold'], [SHAKE + 12, 100, ease.in], [SHAKE + 24, 0, 'hold'], [back, 0, ease.out], [back + 14, 112, ease.soft], [back + 26, 100]]
const turn: Key[] = [[0, 0, 'hold'], [SHAKE - 16, 0, ease.soft], [SHAKE, -5, ease.both], ...[1, 2, 3, 4, 5, 6, 7].map((n): Key => [SHAKE + n * 8, n % 2 ? 7 : -7, ease.both]), [MIXED + 6, 2, ease.soft], [MIXED + 18, 0]]

export const count = scene('count', [240, 620], LOOP, [
  layer('all', { at: [120, 310], pivot: [0, 310], turn }),
  layer('red', { in: 'all' }, draw(liquid, { fill: RED }), draw(hatch(liquid, { light: [-26, -30], edge: 6, only: ([, y]) => y > css + 16 && y < engine - 24 }), { stroke: DARK, width: 3 })),
  layer('engine', { in: 'all' }, draw([[0, sediment(layers.engine), 'hold'], [SHAKE + 14, sediment(layers.engine), ease.in], [MIXED - 14, sediment(0.4), 'hold'], [MIXED + 90, sediment(0.4), ease.soft], [DONE - 8, sediment(layers.engine)]], { fill: SEDIMENT })),
  layer('css', { in: 'all' }, draw(settles(FROM, css), { fill: BONE })),
  ...specks.map((it) => ({ ...it, in: 'all' })),
  layer('light one', { in: 'all', at: [0, (FROM + css) / 2], size: away(DONE - 24) }, draw('M-8 15C-4 21 4 21 8 15', { stroke: INK, width: 4 })),
  layer('light eyes', { in: 'light one', size: lids(70, 250, 620) }, draw(circle(5.5, -15, 0, 7) + circle(5.5, 15, 0, 7), { fill: INK })),
  layer('red one', { in: 'all', at: [0, css + 150], size: away(MIXED + 60) }, draw('M-13 27C-6 36 6 36 13 27', { stroke: BONE, width: 5 })),
  layer('red eyes', { in: 'red one', size: lids(120, 300, 560) }, white(-21, 0, 15), white(21, 0, 15)),
  layer('red pupils', { in: 'red eyes', at: [[0, [0, 0], 'hold'], [150, [0, 0], ease.out], [160, [3, -7], 'hold'], [230, [3, -7], ease.out], [240, [0, 0], 'hold'], [MIXED + 80, [0, 0], ease.out], [MIXED + 92, [0, -7], 'hold'], [DONE, [0, -7], ease.out], [DONE + 10, [0, 0]]] }, pupil(-21, 0, 7), pupil(21, 0, 7)),
  // They are few, and would like to be less.
  layer('dark one', { in: 'all', at: [0, BOTTOM - layers.engine * 0.52], size: away(DONE) }, draw('M-20 -7L-11 -10M20 -7L11 -10', { stroke: BONE, width: 2.5 })),
  layer('dark eyes', { in: 'dark one', size: lids(30, 190, 270) }, white(-13, 0, 5.500), white(13, 0, 5.500), pupil(-12, 1.500, 2.800), pupil(14, 1.500, 2.800)),
  layer('glass', { in: 'all' },
    draw(`M${-HALF - 5} 52V${FROM + HIGH - HALF}C${-HALF - 5} ${FROM + HIGH - 32} -46 ${FROM + HIGH + 5} 0 ${FROM + HIGH + 5}C46 ${FROM + HIGH + 5} ${HALF + 5} ${FROM + HIGH - 32} ${HALF + 5} ${FROM + HIGH - HALF}V52`, { stroke: BONE, width: 5 }),
    draw(`M${-HALF + 14} ${css + 22}V${css + 104}M${-HALF + 14} ${css + 120}V${css + 132}`, { stroke: BONE, width: 4 })),
  layer('stopper', { in: 'all' }, draw(box(180, 40, 8, 0, 34), { fill: RED }), draw(hatch(box(180, 40, 8, 0, 34), { light: [-120, -10], edge: 4 }), { stroke: DARK, width: 3 }), draw(box(148, 14, 3, 0, 60), { fill: DARK })),
])
