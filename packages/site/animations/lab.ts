/**
 * What Bloddie does, in one machine: files fall in at the top, the drop in the window looks at each and decides, and what is left of them
 * goes into one of three tubes. The colors are the same as in count.ts and on the page: light for CSS, red for compiled, dark for the engine.
 */
import { body, drop, pupil, white } from './bloddie.ts'
import { BONE, box, circle, DARK, DEEP, draw, type Drawing, ease, group, hatch, INK, type Key, layer, type Layer, luck, RED, scene } from './lottie.ts'

const TURN = 240, LOOP = TURN * 3, X = 320, WINDOW = 262
const tubes = [{ x: 110, look: BONE }, { x: X, look: RED }, { x: 530, look: DARK }]
const each = <T>(what: (s: number, i: number) => T[]) => [0, 1, 2].flatMap((i) => what(i * TURN, i))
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
/** The simple one is small, and the last one is a lot. */
const big = [0.86, 1, 1.24]
const files = each((s, i): Layer[] => [layer(`file ${i}`, {
  from: s, to: s + 66,
  at: [[s, [X, 84], ease.soft], [s + 20, [X, 74], ease.in], [s + 34, [X, 120], ease.out], [s + 39, [X, 112], ease.soft], [s + 44, [X, 118], ease.in], [s + 64, [X, 300]]],
  turn: [[s, [-9, 7, -5][i]!, ease.soft], [s + 34, [4, -4, 3][i]!, ease.soft], [s + 44, 0]],
  size: [[s, 0, ease.out], [s + 11, big[i]! * 110, ease.soft], [s + 18, big[i]! * 100, 'hold'], [s + 44, [big[i]! * 100, big[i]! * 100], ease.in], [s + 62, [24, big[i]! * 104]]],
}, ...sheet(i === 1))])

/** It swallows, works, and lets go. */
const gulp: Key[] = [[0, [100, 100], 'hold'], ...each((s): Key[] => [[s + 56, [100, 100], ease.out], [s + 63, [103.500, 95], ease.soft], [s + 73, [97.500, 104], ease.soft], [s + 83, [100, 100], 'hold'], [s + 142, [100, 100], ease.out], [s + 150, [98, 103], ease.soft], [s + 160, [101.500, 97.500], ease.soft], [s + 170, [100, 100], 'hold']])]
const shake: Key[] = [[0, 0, 'hold'], ...each((s, i): Key[] => [[s + 84, 0, ease.soft], ...[1, 2, 3, 4, 5, 6, 7].map((n): Key => [s + 84 + n * 7, (n % 2 ? 1 : -1) * (0.6 + i * 0.35), ease.soft]), [s + 140, 0, 'hold']])]
const needle: Key[] = [[0, -70, 'hold'], ...each((s, i): Key[] => [[s + 62, -70, ease.both], [s + 90, [-20, 25, 74][i]!, ease.soft], [s + 104, [-32, 12, 60][i]!, ease.soft], [s + 118, [-22, 24, 72][i]!, ease.soft], [s + 134, [-26, 20, 68][i]!, ease.both], [s + 176, -70, 'hold']])]

const any = luck(5)
const bits = Array.from({ length: 11 }, (_, i) => ({ a: (Math.PI * 2 * i) / 11 + any() * 0.4, far: 46 + any() * 22, w: 5 + any() * 8, turn: any() * 180 }))
/** Round what is in the middle, faster and faster. */
const whirl = each((s, i): Layer[] => [layer(`whirl ${i}`, { in: 'machine', from: s + 56, to: s + 148, at: [0, 0], turn: [[s + 56, 0, ease.in], [s + 148, 700]], size: [[s + 56, 20, ease.out], [s + 74, 100, 'hold'], [s + 116, 100, ease.in], [s + 147, 30]] },
  ...bits.map(({ a, far, w, turn }, n) => draw(box(w, 5, 2), { fill: n % 3 ? BONE : tubes[i]!.look === BONE ? paperShade : tubes[i]!.look }, { at: [Math.cos(a) * far, Math.sin(a) * far], turn })))])

/** Where the drop looks: up to the file, around with it, and then to the tube that it has chosen. */
const looks: Key[] = each((s, i): Key[] => [[s, [0, -6], 'hold'], [s + 52, [0, -6], ease.soft], [s + 64, [0, 5], ease.soft], [s + 76, [5, 0], ease.soft], [s + 86, [0, -5], ease.soft], [s + 95, [-5, 0], ease.soft], [s + 104, [0, 5], ease.soft], [s + 113, [5, 0], ease.soft], [s + 122, [0, -5], ease.soft], [s + 136, [(i - 1) * 6, 6], 'hold'], [s + 206, [(i - 1) * 6, 6], ease.out], [s + 218, [0, -6], 'hold']])
const blink = (...at: number[]): Key[] => [[0, [100, 100], 'hold'], ...at.flatMap((t): Key[] => [[t, [100, 100], ease.in], [t + 4, [110, 8], ease.out], [t + 11, [100, 100], 'hold']])]

const lamps = [0, 1, 2].map((i) => {
  const s = i * TURN
  return layer(`lamp ${i}`, { in: 'machine', at: [-176, -52 + i * 40] },
    draw(circle(11), { fill: DEEP }), draw(circle(11), { stroke: BONE, width: 3 }),
    group({ size: [[0, 0, 'hold'], [s + 128, 0, ease.out], [s + 136, 118, ease.soft], [s + 144, 100, 'hold'], [s + 214, 100, ease.in], [s + 222, 0, 'hold']] }, draw(circle(7.500), { fill: tubes[i]!.look === DARK ? '#d0203c' : tubes[i]!.look })))
})

// The tubes, whose surface is a wave when something falls in.
const TOP = 462, FULL = 536, BOTTOM = 612, HALF = 37
const filled = (left: number, middle: number, right: number) => `M${-HALF} ${left}C${-HALF * 0.6} ${left} ${-HALF * 0.45} ${middle} 0 ${middle}C${HALF * 0.45} ${middle} ${HALF * 0.6} ${right} ${HALF} ${right}V${BOTTOM - HALF}C${HALF} ${BOTTOM - 16} ${20} ${BOTTOM - 1} 0 ${BOTTOM - 1}C-20 ${BOTTOM - 1} ${-HALF} ${BOTTOM - 16} ${-HALF} ${BOTTOM - HALF}Z`
const rack = tubes.flatMap(({ x, look }, i): Layer[] => {
  const hit = i * TURN + 172, wave = (t: number, a: number, m: number): Key<string> => [hit + t, filled(FULL + a, FULL + m, FULL + a), ease.soft]
  const face = look === BONE ? INK : BONE
  return [
    layer(`falls ${i}`, { from: hit - 28, to: hit + 5, at: [[hit - 28, [x, 388], ease.out], [hit - 20, [x, 420], ease.fall], [hit + 4, [x, FULL + 12]]], size: [[hit - 28, [30, 20], ease.out], [hit - 20, [100, 100], ease.soft], [hit, [88, 118]]] }, draw(drop(13), { fill: look })),
    layer(`liquid ${i}`, { at: [x, 0] }, draw([[0, filled(FULL, FULL, FULL), 'hold'], wave(0, 0, 0), wave(6, -7, 20), wave(16, 5, -15), wave(27, -3, 8), wave(39, 1, -4), wave(52, 0, 0)], { fill: look })),
    layer(`face ${i}`, { at: [[0, [x, 574], 'hold'], [hit, [x, 574], ease.out], [hit + 7, [x, 582], ease.soft], [hit + 18, [x, 569], ease.soft], [hit + 30, [x, 574]]], size: blink((hit + 1) % LOOP, (hit + 330) % LOOP) },
      ...(look === BONE ? [draw(circle(4.200, -11, 0, 5.400) + circle(4.200, 11, 0, 5.400), { fill: INK })] : [white(-11, 0, 7.500), white(11, 0, 7.500), ...(i === 2 ? [pupil(-10, 2.500, 3.800), pupil(12, 2.500, 3.800)] : [pupil(-11, 0, 3.800), pupil(11, 0, 3.800)])]),
      // This one would rather be compiled.
      ...(i === 2 ? [draw('M-20 -9L-7 -14M20 -9L7 -14', { stroke: BONE, width: 3 })] : [])),
    layer(`mouth ${i}`, { at: [x, 589] }, draw(i === 2 ? 'M-6 4C-3 -1 3 -1 6 4' : 'M-6 -1C-3 4 3 4 6 -1', { stroke: face, width: 3 })),
    layer(`tube ${i}`, { at: [x, 0] }, draw(`M-46 ${TOP}H46M${-HALF - 4} ${TOP}V${BOTTOM - HALF}C${-HALF - 4} ${BOTTOM - 13} -22 ${BOTTOM + 4} 0 ${BOTTOM + 4}C22 ${BOTTOM + 4} ${HALF + 4} ${BOTTOM - 13} ${HALF + 4} ${BOTTOM - HALF}V${TOP}`, { stroke: BONE, width: 4 }), draw(`M${-HALF + 10} ${TOP + 18}V${TOP + 58}`, { stroke: BONE, width: 3, alpha: 60 })),
    layer(`nozzle ${i}`, { at: [x, 374], pivot: [0, -16], size: [[0, [100, 100], 'hold'], [hit - 40, [100, 100], ease.out], [hit - 30, [126, 88], ease.soft], [hit - 20, [92, 112], ease.soft], [hit - 8, [100, 100], 'hold']] }, draw(box(46, 30, 5), { fill: DARK }), draw(box(58, 11, 4, 0, 14), { fill: RED })),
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
  ...whirl,
  layer('one', { in: 'machine', at: [[0, [0, 8], ease.soft], ...[1, 2, 3, 4, 5, 6].map((n): Key => [n * 120, [0, n % 2 ? 2 : 8], ease.soft])], size: 72 }, ...body()),
  layer('eyes', { in: 'one', at: [2, 2], size: blink(48, 200, 330, 446, 590, 690) }, white(-16, 0, 13), white(20, 0, 13)),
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
