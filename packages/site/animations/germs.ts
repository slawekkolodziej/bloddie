/** What grows in the dish. Each lives from 0 to 180, bursts after that, and has grown again at 300. */
import { BONE, box, circle, DARK, DEEP, draw, type Drawing, ease, group, hatch, INK, type Key, layer, luck, type Point, RED, scene, smooth } from './lottie.ts'
import { drop } from './bloddie.ts'

const LIFE = 180, END = 300, S = 120

const eye = (x: number, y: number, r: number) => [draw(circle(r, x, y, r * 1.2), { fill: BONE }), draw(circle(r * 0.5, x, y + 1, r * 0.6), { fill: INK })]
const spot = (x: number, y: number, r = 3.6) => draw(circle(r, x, y, r * 1.2), { fill: INK })
const blink = (...at: number[]): Key[] => [[0, [100, 100], 'hold'], ...at.flatMap((t): Key[] => [[t, [100, 100], ease.in], [t + 4, [110, 8], ease.out], [t + 11, [100, 100], 'hold']])]
/** Drawings of one half of its life, that come back at the end of each. */
const wobble = (paths: string[], from = 0, to = LIFE): Key<string>[] => Array.from({ length: paths.length + 1 }, (_, i): Key<string> => [from + ((to - from) / paths.length) * i, paths[i % paths.length]!, ease.soft])
const sway = (a: number, b: number, times = 1): Key[] => Array.from({ length: times * 2 + 1 }, (_, i): Key => [(LIFE / times / 2) * i, i % 2 ? b : a, ease.soft])
const breathe = (by: number, times = 2): Key[] => Array.from({ length: times * 2 + 1 }, (_, i): Key => [(LIFE / times / 2) * i, i % 2 ? [100 + by, 100 - by] : [100 - by, 100 + by], ease.soft])
const around = (n: number, r: (i: number, a: number) => number): Point[] => Array.from({ length: n }, (_, i) => { const a = (Math.PI * 2 * i) / n; return [Math.cos(a) * r(i, a), Math.sin(a) * r(i, a)] })

function germ(name: string, look: string, seed: number, back: Drawing[], front: Drawing[]) {
  const any = luck(seed), n = 7
  const bits = Array.from({ length: n }, (_, i) => {
    const a = (Math.PI * 2 * (i + any() * 0.6)) / n, far = 38 + any() * 14, r = 4 + any() * 3.5
    const at = (k: number): Point => [60 + Math.cos(a) * far * k, 60 + Math.sin(a) * far * k]
    return layer(`bit ${i}`, { from: LIFE + 8, to: LIFE + 44, at: [[LIFE + 8, at(0.35), ease.out], [LIFE + 44, at(1)]], turn: (a * 180) / Math.PI - 90, size: [[LIFE + 8, [80, 140], ease.out], [LIFE + 22, [100, 100], ease.in], [LIFE + 44, [0, 0]]] }, draw(drop(r), { fill: look }))
  })
  return scene(name, [S, S], END, [
    ...bits,
    layer('all', { at: [60, 60], size: [[LIFE, [100, 100], ease.soft], [LIFE + 6, [128, 72], ease.in], [LIFE + 10, [0, 0], 'hold'], [LIFE + 74, [0, 0], ease.out], [LIFE + 90, [84, 122], ease.soft], [LIFE + 102, [112, 90], ease.soft], [LIFE + 112, [96, 104], ease.soft], [END, [100, 100]]] }, ...back, ...front),
  ], { alive: [0, LIFE], gone: [LIFE, END] })
}

/** Short hairs all around, which wave one after the other. */
const hairs = (phase: number) => Array.from({ length: 26 }, (_, i) => {
  // Along the outline of the rod: straight, round, straight, round.
  const long = 28, around = long * 2 + Math.PI * 17, s = (((i / 26) * around * 2) % (around * 2)) / 2 * 2 % (around * 2)
  const [x, y, a] = s < long * 2 ? [s - long, -17, -Math.PI / 2] : s < around ? [long, 0, (s - long * 2) / 17 - Math.PI / 2] : s < around + long * 2 ? [long - (s - around), 17, Math.PI / 2] : [-long, 0, (s - around - long * 2) / 17 + Math.PI / 2]
  const from: Point = y ? [x * 0.5, y] : [x * 0.5 + Math.cos(a) * 17, Math.sin(a) * 17], b = a + 0.3 * Math.sin(phase + i * 0.7)
  return `M${from[0]} ${from[1]}L${from[0] + Math.cos(b) * 9} ${from[1] + Math.sin(b) * 9}`
}).join('')
/** Round ones in a row, holding on to each other. */
const chain = Array.from({ length: 5 }, (_, i) => i)
const place = (i: number, sag: number): Point => [-36 + i * 18, sag * Math.cos(((i - 2) / 2) * 1.5) - sag * 0.6]
const four = (of: (phase: number) => string) => [0, 1, 2, 3].map((i) => of(-(Math.PI / 2) * i))
/** As often as it takes for a quick thing. */
const again = (paths: string[], times: number) => wobble(Array.from({ length: times }, () => paths).flat())
const amoeba = (phase: number) => smooth(around(9, (_, a) => 34 + 6 * Math.sin(a * 2 + phase) + 6 * Math.cos(a * 3 - phase)), true)
const spikes = Array.from({ length: 9 }, (_, i) => (Math.PI * 2 * i) / 9)
const bump = smooth(around(16, (i) => (i % 2 ? 36 : 30)), true)
const rod = box(62, 34, 17)

export const germs = {
  blob: germ('blob', RED, 3, [], [group({ size: breathe(4), turn: sway(-5, 5) },
    draw(bump, { fill: RED }), draw(hatch(circle(29), { light: [-10, -8], gap: 7, edge: 1 }), { stroke: DARK, width: 2.5 }),
    group({ at: [[0, [-1, -3], 'hold'], [40, [-1, -3], ease.out], [48, [5, -3], 'hold'], [110, [5, -3], ease.out], [118, [-1, -3], 'hold']], size: blink(74, 150) }, ...eye(0, 0, 11))) ]),
  rod: germ('rod', BONE, 4, [], [group({ turn: sway(-32, -20), at: [[0, [2, 2], ease.soft], [45, [5, -1], ease.soft], [135, [-1, 3], ease.soft], [LIFE, [2, 2]]] },
    draw(again(four(hairs), 3), { stroke: BONE, width: 2.5 }),
    draw(rod, { fill: BONE }), draw(hatch(rod, { light: [-12, -10], gap: 7, edge: 3 }), { stroke: '#c9b6aa', width: 2.5 }),
    group({ at: [12, -3], size: blink(30, 120) }, spot(-6, 0), spot(7, 0)), draw('M9 6C11 8 14 8 16 6', { stroke: INK, width: 2.5 })) ]),
  virus: germ('virus', DARK, 5, [], [group({ turn: [[0, 0, ease.linear], [LIFE, 40]] },
    draw(spikes.map((a) => `M${Math.cos(a) * 22} ${Math.sin(a) * 22}L${Math.cos(a) * 37} ${Math.sin(a) * 37}`).join(''), { stroke: RED, width: 3 }),
    draw(spikes.map((a) => circle(5, Math.cos(a) * 39, Math.sin(a) * 39)).join(''), { fill: RED })),
    group({ size: breathe(3) }, draw(circle(27), { fill: DARK }), draw(hatch(circle(27), { light: [-9, -8], gap: 7, edge: 3 }), { stroke: RED, width: 2.5 })),
    group({ at: [-1, -3], size: blink(20, 100) }, ...eye(-9, 0, 7), ...eye(9, 0, 7)), draw('M-14 -15L-5 -11M14 -15L5 -11', { stroke: INK, width: 3 }) ]),
  chain: germ('chain', RED, 6, [], [group({ turn: sway(24, 32) },
    ...chain.map((i) => group({ at: [[0, place(i, -9), ease.soft], [45 + i * 4, place(i, 9), ease.soft], [90, place(i, -9), ease.soft], [135 + i * 4, place(i, 9), ease.soft], [LIFE, place(i, -9)]] },
      draw(circle(11.500), { fill: i % 2 ? DARK : RED }), ...(i % 2 ? [] : [draw(hatch(circle(11.500), { light: [-6, -5], gap: 5, edge: 2, least: 3 }), { stroke: DARK, width: 2 })]),
      ...(i === 4 ? [group({ size: blink(66) }, ...eye(-4, -3, 5.500), ...eye(6, -3, 5.500))] : [])))) ]),
  amoeba: germ('amoeba', RED, 7, [], [group({ turn: sway(0, 10) },
    draw(wobble(four(amoeba)), { fill: DEEP }), draw(wobble(four(amoeba)), { stroke: RED, width: 3 }),
    group({ at: [[0, [4, 8], ease.soft], [90, [-6, 11], ease.soft], [LIFE, [4, 8]]] }, draw(circle(8), { fill: RED }), draw(circle(3, -2, -2), { fill: BONE })),
    draw(circle(3, -16, 4) + circle(2.4, 17, -2), { fill: DARK }),
    group({ at: [0, -9], size: blink(96) }, ...eye(-7, 0, 5.5), ...eye(7, 0, 5.5))) ]),
  twins: germ('twins', BONE, 8, [], [group({ turn: sway(12, 24) },
    ...[-1, 1].map((side) => group({ at: [[0, [side * 14, 0], ease.both], [60, [side * 22, 0], 'hold'], [110, [side * 22, 0], ease.both], [LIFE, [side * 14, 0]]], size: [[0, [100, 100], ease.both], [30, [92, 106], ease.soft], [66, [104, 97], ease.soft], [86, [100, 100], 'hold'], [110, [100, 100], ease.soft], [150, [94, 104], ease.soft], [LIFE, [100, 100]]] },
      draw(circle(20), { fill: BONE }), draw(hatch(circle(20), { light: [-9, -8], gap: 6, edge: 2.5 }), { stroke: '#c9b6aa', width: 2.5 }),
      group({ at: [[0, [side * -2, -3], 'hold'], [64, [side * -2, -3], ease.out], [72, [side * -7, -3], 'hold'], [112, [side * -7, -3], ease.out], [120, [side * -2, -3], 'hold']], size: blink(side > 0 ? 80 : 90) }, spot(-5, 0, 3), spot(5, 0, 3)), draw('M-3 5C-1 7 1 7 3 5', { stroke: INK, width: 2 })))) ]),
}
