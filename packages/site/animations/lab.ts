/**
 * What Bloddie does, in one machine: a few files fall in at once, are ground, and their juice drips into three tubes. It is as much in each tube
 * as there are files of that kind in the blood count, Lottie and Rive together, without those that don't work yet: about two drops and a small one
 * for CSS, seven for compiled, and one that is tiny for what stays as it is. The colors are the same as in count.ts and on the page.
 */
import corpus from '../src/data/corpus.json' with { type: 'json' }
import { body, drop, pupil, white } from './bloddie.ts'
import { area, level, wall } from './count-layers.ts'
import { BONE, box, circle, DARK, DEEP, draw, type Drawing, ease, group, hatch, INK, type Key, layer, type Layer, luck, RED, scene } from './lottie.ts'

const LOOP = 720, X = 320, WINDOW = 262
/** When the machine grinds, and when the tubes run empty for what comes next. */
const GRIND = 58, READY = 236, DRAIN = 128
const tubes = [{ x: 110, look: BONE }, { x: X, look: RED }, { x: 530, look: DARK }]
const { lottie, rive } = corpus
const kinds = [lottie.css + rive.css, lottie.compiled + rive.compiled, lottie.engine], every = kinds[0]! + kinds[1]! + kinds[2]!
/** Which tube each drop falls into, and how large it is: 1 is a seventh of what is compiled. */
const one = kinds[1]! / 7
const drips = [1, 0, 1, 1, 0, 1, 1, 2, 1, 0, 1].map((tube, n) => ({ tube, hit: READY + 34 + n * 30, size: tube === 1 ? 1 : tube === 2 ? kinds[2]! / one : n === 9 ? kinds[0]! / one - 2 : 1 }))
const paperShade = '#cdbfb2'

const paper = 'M-52 -132H24L52 -104V0H-52Z'
const sheet = (rive: boolean): Drawing[] => [
  draw(paper, { fill: BONE }), draw('M24 -132V-104H52Z', { fill: paperShade }),
  // One has braces in it, and the other states and the ways between them.
  ...(rive
    ? [draw('M-20 -80C-8 -98 10 -96 18 -84M20 -62C8 -46 -12 -46 -20 -60', { stroke: INK, width: 5 }), draw(circle(10, -27, -70) + circle(10, 25, -72), { fill: INK })]
    : [draw('M-14 -92C-24 -92 -20 -78 -22 -74C-23 -71 -28 -70 -28 -70C-28 -70 -23 -69 -22 -66C-20 -62 -24 -48 -14 -48M10 -92C20 -92 16 -78 18 -74C19 -71 24 -70 24 -70C24 -70 19 -69 18 -66C16 -62 20 -48 10 -48', { stroke: INK, width: 5 })]),
  draw('M-34 -28H34M-34 -15H12', { stroke: paperShade, width: 5 }),
]
/** The first ones are already in the air when it begins, so that the still picture has them, too. */
const batch = [[-46, -58, 0.7, -12], [-30, 36, 0.62, 9], [-14, -8, 0.74, 4], [8, 62, 0.56, 14], [20, -40, 0.64, -7], [32, 18, 0.72, 8]] as const
const files = batch.flatMap(([start, x, big, turn], i): Layer[] => {
  const y = 80 - (i % 3) * 3
  const file = (s: number, name: string, from: number, to: number) => layer(name, {
    from, to,
    at: [[s, [X + x, y], ease.soft], [s + 26, [X + x, y - 9], ease.soft], [s + 48, [X + x, y - 2], ease.in], [s + 64, [X + x * 0.4, 136], ease.linear], [s + 78, [X, 290]]],
    turn: [[s, turn * 1.6, ease.soft], [s + 48, turn, ease.in], [s + 78, -turn]],
    size: [[s, 0, ease.out], [s + 12, big * 112, ease.soft], [s + 20, [big * 100, big * 100], 'hold'], [s + 54, [big * 100, big * 100], ease.soft], [s + 68, [36, big * 104], ease.linear], [s + 78, [20, big * 104]]],
  }, ...sheet(i % 3 === 1))
  return start < 0 ? [file(start, `file ${i}`, 0, start + 79), file(start + LOOP, `next file ${i}`, start + LOOP, LOOP)] : [file(start, `file ${i}`, start, start + 79)]
})

/** It swallows each file, and squeezes out each drop. */
const gulp: Key[] = [[0, [100, 100], 'hold'], ...batch.map(([s], n): Key => [s + 76, n % 2 ? [98, 103] : [102.5, 96.5], ease.soft]), [GRIND + 66, [100, 100], 'hold'], ...drips.flatMap(({ hit }): Key[] => [[hit - 30, [100, 100], ease.soft], [hit - 22, [101.2, 98.2], ease.soft], [hit - 12, [99.6, 100.6], ease.soft], [hit - 2, [100, 100], 'hold']])]
const shake: Key[] = [[0, 0, 'hold'], [GRIND + 14, 0, ease.soft], ...Array.from({ length: 21 }, (_, n): Key => [GRIND + 21 + n * 7, (n % 2 ? 1 : -1) * 1.3 * Math.min(1, (n + 2) / 6, (22 - n) / 5), ease.soft]), [READY - 6, 0, 'hold']]
const needle: Key[] = [[0, -70, 'hold'], [GRIND - 20, -70, ease.both], [GRIND + 40, 40, ease.soft], [GRIND + 62, 28, ease.soft], [GRIND + 96, 72, ease.soft], [GRIND + 116, 60, ease.soft], [GRIND + 140, 73, ease.soft], [READY, 62, ease.both], [drips.at(-1)!.hit, -70, 'hold']]

const any = luck(5)
const bits = Array.from({ length: 14 }, (_, i) => ({ a: (Math.PI * 2 * i) / 14 + any() * 0.4, far: 44 + any() * 25, w: 5 + any() * 8, turn: any() * 180 }))
/** Round what is in the middle, faster and faster. */
const whirl = layer('whirl', { in: 'machine', from: GRIND - 14, to: READY + 6, at: [0, 0], turn: [[GRIND - 14, 0, [0.5, 0.1, 0.8, 0.7]], [READY + 6, 1500]], size: [[GRIND - 14, 20, ease.out], [GRIND + 26, 100, 'hold'], [READY - 40, 100, ease.in], [READY + 5, 24]] },
  ...bits.map(({ a, far, w, turn }, n) => draw(box(w, 5, 2), { fill: [BONE, RED, RED, paperShade, RED, DARK, RED][n % 7]! }, { at: [Math.cos(a) * far, Math.sin(a) * far], turn })))

/** Where the drop looks: up to the files, around with them, and then after each drop. */
const looks: Key[] = [[0, [0, -6], 'hold'], [GRIND + 8, [0, -6], ease.soft], ...Array.from({ length: 13 }, (_, n): Key => [GRIND + 20 + n * 11, [[5, 0], [0, 5], [-5, 0], [0, -5]][n % 4]!, ease.soft]), ...drips.flatMap(({ tube, hit }): Key[] => [[hit - 26, [(tube - 1) * 6, 6], 'hold'], [hit - 6, [(tube - 1) * 6, 6], ease.soft]]), [LOOP - 104, [0, 6], 'hold'], [LOOP - 52, [0, 6], ease.out], [LOOP - 40, [0, -6]]]
const blink = (...at: number[]): Key[] => [[0, [100, 100], 'hold'], ...at.flatMap((t): Key[] => [[t, [100, 100], ease.in], [t + 4, [110, 8], ease.out], [t + 11, [100, 100], 'hold']])]

const lamps = [0, 1, 2].map((i) => layer(`lamp ${i}`, { in: 'machine', at: [-176, -52 + i * 40] },
  draw(circle(11), { fill: DEEP }), draw(circle(11), { stroke: BONE, width: 3 }),
  group({ size: [[0, 0, 'hold'], ...drips.filter(({ tube }) => tube === i).flatMap(({ hit }): Key[] => [[hit - 26, 0, ease.out], [hit - 20, 118, ease.soft], [hit - 14, 100, 'hold'], [hit - 4, 100, ease.in], [hit + 2, 0, 'hold']])] }, draw(circle(7.500), { fill: tubes[i]!.look === DARK ? '#d0203c' : tubes[i]!.look }))))

// The tubes, whose surface is a wave when something falls in.
const TOP = 462, BOTTOM = 612, HALF = 37, HIGH = 126
/** `h` high at the walls, and `bump` more in the middle. Its bottom is a part of a circle, if it doesn't reach the straight walls. */
const filled = (h: number, bump = 0) => {
  const w = wall(h, HALF), y = BOTTOM - h, from = Math.max(y, BOTTOM - HALF), turn = Math.asin(Math.min(1, w / HALF)), k = (4 / 3) * Math.tan(turn / 4) * HALF, [c, s] = [Math.cos(turn) * k, Math.sin(turn) * k]
  return `M${-w} ${y}C${-w * 0.6} ${y} ${-w * 0.45} ${y - bump} 0 ${y - bump}C${w * 0.45} ${y - bump} ${w * 0.6} ${y} ${w} ${y}L${w} ${from + 0.02}C${w - c} ${from + s} ${k} ${BOTTOM} 0 ${BOTTOM}C${-k} ${BOTTOM} ${-w + c} ${from + s} ${-w} ${from + 0.02}Z`
}
/** All that comes out of the machine. */
const juice = (area(HIGH, HALF) * every) / kinds[1]!
/** Where the eyes are above the bottom, and how large. If there is only a little, they look out of it. */
const eyes = (h: number, look: string) => (look === BONE ? 4 : 8) + h * 0.52, open = (h: number) => Math.min(100, 62 + h * 0.8)
const rack = tubes.flatMap(({ x, look }, i): Layer[] => {
  const mine = drips.filter(({ tube }) => tube === i), full = level((juice * kinds[i]!) / every, HALF)
  // A little stays in, so that nobody disappears whose eyes can be seen on black.
  const low = look === BONE ? 0.5 : Math.min(full * 0.6, 5)
  let sum = 0
  const total = mine.reduce((all, { size }) => all + size, 0)
  const steps = mine.map(({ hit, size }, n) => {
    const before = n ? level((juice * kinds[i]! * sum) / total / every, HALF) : low
    sum += size
    return { hit, size, before: Math.max(low, before), after: level((juice * kinds[i]! * sum) / total / every, HALF), time: Math.min(1, ((mine[n + 1]?.hit ?? Infinity) - hit) / 56) }
  })
  /** Something for each level: at first what is left of the last time, then it runs out, and rises with each drop. */
  const goes = <T>(what: (h: number, bump: number) => T): Key<T>[] => [[0, what(full, 0), 'hold'], [DRAIN, what(full, 0), ease.in], [DRAIN + 26, what(full * 0.5 + low * 0.5, -Math.min(9, full * 0.2)), ease.linear], [DRAIN + 48, what(low, 0), 'hold'],
    ...steps.flatMap(({ hit, before, after, time, size }): Key<T>[] => {
      const by = Math.min(after * 0.3, 15 * Math.sqrt(size)), at = (part: number) => before + (after - before) * part
      return [[hit, what(before, 0), ease.out], [hit + 6 * time, what(at(0.45), -Math.min(by, at(0.45) * 0.6)), ease.soft], [hit + 16 * time, what(at(0.85), by * 0.8), ease.soft], [hit + 29 * time, what(after, -by * 0.35), ease.soft], [hit + 46 * time, what(after, 0), 'hold']]
    })]
  const gone = look === BONE
  return [
    ...mine.map(({ hit, size }, n) => layer(`falls ${i} ${n}`, { from: hit - 22, to: hit + 4, at: [[hit - 22, [x, 388], ease.out], [hit - 16, [x, 412], ease.fall], [hit + 3, [x, BOTTOM - steps[n]!.before - 4]]], size: [[hit - 22, [30, 20], ease.out], [hit - 15, [100, 100], ease.soft], [hit, [88, 118]]] }, draw(drop(14 * Math.max(0.36, Math.sqrt(size))), { fill: look }))),
    layer(`liquid ${i}`, { at: [x, 0] }, draw(goes((h, bump) => filled(h, bump)), { fill: look })),
    layer(`face ${i}`, { at: goes((h, bump): number[] => [x, BOTTOM - eyes(h, look) - bump * 0.5]), size: goes((h): number[] => (gone && h < 9 ? [0, 0] : [open(h), open(h)])) },
      group({ size: blink(...[[30, 330, 650], [90, 420, 600], [14, 300, 560]][i]!) }, ...(look === BONE ? [draw(circle(4.200, -11, 0, 5.400) + circle(4.200, 11, 0, 5.400), { fill: INK })] : [white(-11, 0, 7.500), white(11, 0, 7.500), ...(i === 2 ? [pupil(-10, 2.500, 3.800), pupil(12, 2.500, 3.800)] : [pupil(-11, 0, 3.800), pupil(11, 0, 3.800)])])),
      // This one would rather be compiled.
      ...(i === 2 ? [draw('M-20 -11L-7 -16M20 -11L7 -16', { stroke: BONE, width: 3 })] : [group({ size: goes((h): number => (h > 24 ? 100 : 0)) }, draw('M-6 14C-3 19 3 19 6 14', { stroke: look === BONE ? INK : BONE, width: 3 }))])),
    layer(`tube ${i}`, { at: [x, 0] }, draw(`M-46 ${TOP}H46M${-HALF - 4} ${TOP}V${BOTTOM - HALF}C${-HALF - 4} ${BOTTOM - 14.4} ${-22.6} ${BOTTOM + 4} 0 ${BOTTOM + 4}C22.6 ${BOTTOM + 4} ${HALF + 4} ${BOTTOM - 14.4} ${HALF + 4} ${BOTTOM - HALF}V${TOP}`, { stroke: BONE, width: 4 }), draw(`M${-HALF + 10} ${TOP + 18}V${TOP + 58}`, { stroke: BONE, width: 3, alpha: 60 })),
    layer(`nozzle ${i}`, { at: [x, 374], pivot: [0, -16], size: [[0, [100, 100], 'hold'], ...mine.flatMap(({ hit }): Key[] => [[hit - 28, [100, 100], ease.out], [hit - 21, [126, 88], ease.soft], [hit - 13, [92, 112], ease.soft], [hit - 3, [100, 100], 'hold']])] }, draw(box(46, 30, 5), { fill: DARK }), draw(box(58, 11, 4, 0, 14), { fill: RED })),
  ]
})

const shell = box(480, 226, 26)
/** All of it a little lower than it is drawn here, for the files above it. */
const DOWN = 52
export const lab = scene('lab', [640, 676], LOOP, [
  layer('all', { at: [0, DOWN] }),
  ...[  ...rack.filter(({ name }) => !name.startsWith('nozzle')),
  ...rack.filter(({ name }) => name.startsWith('nozzle')),
  layer('machine', { at: [X, WINDOW], pivot: [0, 0], size: gulp, turn: shake }),
  layer('back of the funnel', { in: 'machine' }, draw(circle(108, 0, -168, 10), { fill: '#6d0f1f' })),
  ...files,
  layer('funnel', { in: 'machine' }, draw('M-108 -168C-108 -155 108 -155 108 -168L58 -108H-58Z', { fill: RED }), draw(hatch('M-108 -160H108L58 -108H-58Z', { light: [-60, -4], edge: 4 }), { stroke: DARK, width: 3 })),
  layer('shell', { in: 'machine' }, draw(shell, { fill: RED }), draw(hatch(shell, { light: [-40, -26], edge: 5 }), { stroke: DARK, width: 3 }), draw(circle(97), { fill: DARK }), draw(circle(84), { fill: '#1a0509' })),
  whirl,
  layer('one', { in: 'machine', at: [[0, [0, 8], ease.soft], ...[1, 2, 3, 4, 5, 6].map((n): Key => [n * 120, [0, n % 2 ? 2 : 8], ease.soft])], size: 72 }, ...body()),
  layer('eyes', { in: 'one', at: [2, 2], size: blink(30, 250, 385, 512, 630, 700) }, white(-16, 0, 13), white(20, 0, 13)),
  layer('pupils', { in: 'eyes', at: looks }, pupil(-16, 0, 6.500), pupil(20, 0, 6.500)),
  layer('smile', { in: 'one' }, draw('M-9 27C-4 33 8 33 13 27', { stroke: BONE, width: 4 })),
  layer('window', { in: 'machine' }, draw(circle(84), { stroke: BONE, width: 5 }), draw('M-62 -22C-58 -42 -44 -58 -26 -65', { stroke: BONE, width: 4 })),
  ...lamps,
  layer('gauge', { in: 'machine', at: [172, -34] }, draw(circle(36), { fill: DEEP }), draw(circle(36), { stroke: BONE, width: 4 }),
    draw([-70, -35, 0, 35, 70].map((a) => { const r = (a * Math.PI) / 180; return `M${Math.sin(r) * 29} ${-Math.cos(r) * 29}L${Math.sin(r) * 23} ${-Math.cos(r) * 23}` }).join(''), { stroke: BONE, width: 2.500 }),
    group({ turn: needle }, draw('M0 4V-21', { stroke: RED, width: 4 })), draw(circle(4.500), { fill: BONE })),
  layer('vents', { in: 'machine', at: [172, 46] }, draw('M-26 0H26M-26 14H26M-26 28H26', { stroke: DEEP, width: 5 })),
  ].map((it) => ({ in: 'all', ...it })),
])
