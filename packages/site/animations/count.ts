/**
 * The blood count: two tubes, for Lottie and for Rive, that have settled into layers, as blood does in a centrifuge. CSS is light and on top, and
 * compiled files are most of it. The sediment is what needs the full engine, or for Rive what doesn't work yet, and that one is still asleep.
 * Now and then somebody shakes them, one after the other, and they settle again.
 */
import { pupil, white } from './bloddie.ts'
import { FROM, HALF, HIGH, type Layers, tubes, wall } from './count-layers.ts'
import { BONE, box, circle, DARK, draw, ease, hatch, INK, type Key, layer, luck, RED, scene } from './lottie.ts'

const LOOP = 660, BOTTOM = FROM + HIGH, SLEEPY = '#a39b96'
type Tube = {
  name: string, layers: Layers, seed: number
  /** When it is shaken. */
  shake: number
  /** When they blink: css, compiled, the sediment. */
  blinks: [number[], number[], number[]]
  /** Where the compiled one looks while nothing happens, and from when to when. */
  look: [at: [number, number], from: number, to: number]
  stopper: string
  /** The color of the sediment, and if it sleeps. */
  dark: string, asleep?: boolean
}

const tube = ({ name, layers, seed, shake: SHAKE, blinks, look, stopper, dark, asleep }: Tube) => {
  const MIXED = SHAKE + 62, DONE = SHAKE + 260
  const css = FROM + layers.css, low = layers.sediment, rest = BOTTOM - low
  const cut = (top: number, bottom: number) => `M${-HALF} ${top}H${HALF}V${bottom}H${-HALF}Z`
  const liquid = `M${-HALF} ${FROM}H${HALF}V${FROM + HIGH - HALF}C${HALF} ${FROM + HIGH - 35} 43 ${FROM + HIGH} 0 ${FROM + HIGH}C-43 ${FROM + HIGH} ${-HALF} ${FROM + HIGH - 35} ${-HALF} ${FROM + HIGH - HALF}Z`
  /** A layer thins out while it is shaken, and comes back from the top. */
  const settles = (start: number, end: number): Key<string>[] => [[0, cut(start, end), 'hold'], [SHAKE + 14, cut(start, end), ease.in], [MIXED - 14, cut(start, start + 0.4), 'hold'], [MIXED + 50, cut(start, start + 0.4), ease.soft], [DONE - 20, cut(start, end)]]

  const any = luck(seed)
  /** The sediment, so high: grains on top, and the round bottom of the tube below. */
  const dots = low > HALF ? 27 : 13, grains = [0, 3, 1, 4, 2, 5, 1.5, 4, 0.5, 3, 0]
  const sediment = (h: number) => {
    const wide = wall(h), turn = Math.asin(wide / HALF), k = Math.min(1, h / 20)
    const rim = grains.map((it, i) => [-wide + (2 * wide * i) / (grains.length - 1), BOTTOM - h - it * k])
    const round = Array.from({ length: dots }, (_, i) => { const a = turn * (1 - (2 * (i + 1)) / (dots + 1)); return [Math.sin(a) * HALF, BOTTOM - HALF + Math.cos(a) * HALF] })
    return `M${[...rim, ...round].map((it) => it.map((n) => n!.toFixed(2)).join(' ')).join('L')}Z`
  }
  /** It is whirled up, and sinks down again. The round part comes last, or first. */
  const via = low > HALF
  const sinks: Key<string>[] = [[0, sediment(low), 'hold'], [SHAKE + 14, sediment(low), ease.in], ...(via ? [[SHAKE + 34, sediment(HALF), ease.out] as Key<string>] : []), [MIXED - 14, sediment(0.4), 'hold'], [MIXED + 60, sediment(0.4), ease.soft], ...(via ? [[MIXED + 110, sediment(HALF), ease.soft] as Key<string>] : []), [DONE - 8, sediment(low)]]
  /** What the layers are made of, on its way through the red. */
  const speck = (n: number, look: string, home: () => number, r: number, half = HALF - 14) => layer(`${look} ${n}`, { from: SHAKE + 14, to: DONE },
    draw(circle(r * (0.7 + any() * 0.6)), { fill: look }, (() => {
      const x = (any() * 2 - 1) * half, start = home(), far = FROM + 60 + any() * (HIGH - 120), side = (any() * 2 - 1) * (HALF - 14), t = any() * 50
      return { at: [[SHAKE + 16, [x, start], ease.both], [MIXED - 14, [side, far], ease.soft], [MIXED + 10 + t, [side * 0.8, far + 12], ease.both], [DONE - 70 + t, [x, start]]] satisfies Key[], size: [[SHAKE + 14, 0, ease.out], [SHAKE + 30, 100, 'hold'], [DONE - 74 + t, 100, ease.in], [DONE - 58 + t, 0]] satisfies Key[] }
    })()))
  const specks = [
    ...Array.from({ length: Math.round(layers.css / 4) }, (_, i) => speck(i, BONE, () => FROM + 12 + any() * Math.max(0, layers.css - 24), 8)),
    ...Array.from({ length: low > HALF ? 26 : 6 }, (_, i) => speck(i, dark, () => BOTTOM - low * (low > HALF ? 0.3 + any() * 0.6 : 0.5), 9, low > HALF ? HALF - 20 : 34)),
  ]
  /** They shut their eyes while it is shaken. */
  const lids = (...at: number[]): Key[] => [[0, [100, 100], 'hold'], ...at.flatMap((t): Key[] => [[t, [100, 100], ease.in], [t + 4, [110, 8], ease.out], [t + 11, [100, 100], 'hold']])]
  const away = (back: number): Key[] => [[0, 100, 'hold'], [SHAKE + 12, 100, ease.in], [SHAKE + 24, 0, 'hold'], [back, 0, ease.out], [back + 14, 112, ease.soft], [back + 26, 100]]
  const glance = (at: [number, number], from: number, to: number): Key[] => [[from, [0, 0], ease.out], [from + 10, at, 'hold'], [to, at, ease.out], [to + 10, [0, 0], 'hold']]
  /** It watches the others settle. */
  const glances: Key[] = [[0, [0, 0], 'hold'], ...glance(...look), ...glance([0, -7], MIXED + 80, DONE)]
  const turn: Key[] = [[0, 0, 'hold'], [SHAKE - 16, 0, ease.soft], [SHAKE, -5, ease.both], ...[1, 2, 3, 4, 5, 6, 7].map((n): Key => [SHAKE + n * 8, n % 2 ? 7 : -7, ease.both]), [MIXED + 6, 2, ease.soft], [MIXED + 18, 0]]

  return scene(name, [240, 620], LOOP, [
    layer('all', { at: [120, 310], pivot: [0, 310], turn }),
    layer('red', { in: 'all' }, draw(liquid, { fill: RED }), draw(hatch(liquid, { light: [-26, -30], edge: 6, only: ([, y]) => y > css + 16 && y < rest - 24 }), { stroke: DARK, width: 3 })),
    layer('sediment', { in: 'all' }, draw(sinks, { fill: dark })),
    layer('css', { in: 'all' }, draw(settles(FROM, css), { fill: BONE })),
    ...specks.map((it) => ({ ...it, in: 'all' })),
    // A thin layer has room for the eyes only.
    layer('light one', { in: 'all', at: [0, (FROM + css) / 2], size: away(DONE - 24) }, ...(layers.css > 60 ? [draw('M-8 15C-4 21 4 21 8 15', { stroke: INK, width: 4 })] : [])),
    layer('light eyes', { in: 'light one', size: lids(...blinks[0]) }, draw(layers.css > 60 ? circle(5.5, -15, 0, 7) + circle(5.5, 15, 0, 7) : circle(3.5, -10, 0, 4.500) + circle(3.5, 10, 0, 4.500), { fill: INK })),
    layer('red one', { in: 'all', at: [0, css + (rest - css) * 0.46], size: away(MIXED + 60) }, draw('M-13 27C-6 36 6 36 13 27', { stroke: BONE, width: 5 })),
    layer('red eyes', { in: 'red one', size: lids(...blinks[1]) }, white(-21, 0, 15), white(21, 0, 15)),
    layer('red pupils', { in: 'red eyes', at: glances.sort((a, b) => a[0] - b[0]) }, pupil(-21, 0, 7), pupil(21, 0, 7)),
    layer('dark one', { in: 'all', at: [0, BOTTOM - low * 0.52], size: away(DONE) }, ...(asleep
      ? [draw('M-29 -5C-26 2 -16 2 -13 -5M13 -5C16 2 26 2 29 -5', { stroke: SLEEPY, width: 4 }), draw(circle(4, 0, 17, 5), { stroke: SLEEPY, width: 3.5 })]
      // They are few, and would like to be less.
      : [draw('M-20 -7L-11 -10M20 -7L11 -10', { stroke: BONE, width: 2.5 })])),
    ...(asleep
      ? [0, 42, 84].map((late, i) => layer(`z ${i}`, { in: 'all', from: DONE + 40 + late, to: DONE + 140 + late, at: [[DONE + 40 + late, [34, BOTTOM - low * 0.52 - 22], ease.out], [DONE + 140 + late, [52 - i * 5, BOTTOM - low - 14]]], size: [[DONE + 40 + late, 0, ease.out], [DONE + 70 + late, 100, 'hold'], [DONE + 118 + late, 100, ease.in], [DONE + 140 + late, 0]] }, draw('M-6 -7H6L-6 7H6', { stroke: BONE, width: 3.5 })))
      : [layer('dark eyes', { in: 'dark one', size: lids(...blinks[2]) }, white(-13, 0, 5.500), white(13, 0, 5.500), pupil(-12, 1.500, 2.800), pupil(14, 1.500, 2.800))]),
    layer('glass', { in: 'all' },
      draw(`M${-HALF - 5} 52V${FROM + HIGH - HALF}C${-HALF - 5} ${FROM + HIGH - 32} -46 ${FROM + HIGH + 5} 0 ${FROM + HIGH + 5}C46 ${FROM + HIGH + 5} ${HALF + 5} ${FROM + HIGH - 32} ${HALF + 5} ${FROM + HIGH - HALF}V52`, { stroke: BONE, width: 5 }),
      draw(`M${-HALF + 14} ${css + 22}V${css + 104}M${-HALF + 14} ${css + 120}V${css + 132}`, { stroke: BONE, width: 4 })),
    layer('stopper', { in: 'all' }, draw(box(180, 40, 8, 0, 34), { fill: stopper }), draw(hatch(box(180, 40, 8, 0, 34), { light: [-120, -10], edge: 4 }), { stroke: DARK, width: 3 }), draw(box(148, 14, 3, 0, 60), { fill: DARK })),
  ])
}

export const count = tube({ name: 'count', layers: tubes.lottie, seed: 23, shake: 330, blinks: [[70, 250, 620], [120, 300, 560], [30, 190, 270]], look: [[3, -7], 150, 230], stopper: RED, dark: '#5c0c1c' })
/** It looks down at the one that sleeps. */
export const countRive = tube({ name: 'count-rive', layers: tubes.rive, seed: 7, shake: 90, blinks: [[40, 400, 590], [20, 420, 610], []], look: [[0, 8], 450, 560], stopper: BONE, dark: '#3b3432', asleep: true })
