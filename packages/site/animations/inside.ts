/**
 * The drop in the name of the page. Hold it, and it fills until it takes you in: to the castle (castle.ts) and to the four who
 * live there (residents.ts). Leave, and it closes behind you. `machine` below says what leads where, inside-sound.ts how it sounds.
 */
import { body, drop, pupil, shine, white } from './bloddie.ts'
import { around } from './castle.ts'
import { MIDDLE, wayFrom } from './inside-way.ts'
import { END, from, GONE, type Part, POP, PUMP, SHUT, SMALL, to } from './inside-times.ts'
import { circle, DARK, draw, ease, group, INK, type Key, layer, type Layer, luck, type Point, RED, scene, smooth, type Voice } from './lottie.ts'
import { blend, event, flag, go, machine as write, over, set, state, tell } from './machine.ts'

const SIZE = 1600, C = SIZE / 2
const loose = luck(21)

const way = wayFrom(MIDDLE, 100)
const shut: Point = [112, 9]

// The drop that one holds. Around it there is nothing: the page shows through.
const filled = [100, 135, 175, 220, 268, 318, 368, 420]
const swelling: Key[] = [[0, [100, 100], 'hold'], ...PUMP.flatMap((t, i): Key[] => { const a = filled[i]!, b = filled[i + 1]!, k = i / 7; return [[t, [a, a], ease.out], [t + 7, [b * (1.09 + k * 0.03), b * (0.95 - k * 0.03)], ease.soft], [t + 18 - i, [b * 0.98, b * 1.03], ease.soft]] })]
const cover = 4200
const A = from.charge, B = from.burst, L = from.leave
const holeAt = (r: number, spin: number) => `M-1400 -1400H1400V1400H-1400Z${smooth(around(16, (a) => r * (1 + 0.05 * Math.sin(a * 3 + spin) + 0.035 * Math.sin(a * 5 - spin))).reverse(), true)}`
const edgeAt = (r: number, spin: number) => smooth(around(16, (a) => r * (1 + 0.05 * Math.sin(a * 3 + spin) + 0.035 * Math.sin(a * 5 - spin))).reverse(), true)
const OPEN = 1320, opens: [number, number, number, Key[2]?][] = [[B + 25, 2, 0, ease.in], [B + 50, 260, 1, [0.4, 0.3, 0.7, 0.8]], [B + 84, OPEN, 2, 'hold'], [L, OPEN, 2, ease.both], [L + SHUT, 2, 0]]
const trembling = Array.from({ length: 34 }, (_, i): Key => [110 + i * 3, (i % 2 ? 1 : -1) * ((i / 34) ** 2) * 2.6, ease.linear])
const grown: Layer[] = [
  ...PUMP.slice(1).map((t, i) => layer(`wave ${i}`, { in: 'way', from: t, to: t + 50, at: [0, 0], size: [[t, filled[i + 2]! * 0.62, ease.out], [t + 50, filled[i + 2]! * 1.35]], fade: [[t, 70, ease.out], [t + 50, 0]] }, draw(circle(100), { stroke: DARK, width: 1.2 }))),
  layer('held', {
    in: 'way', at: [[0, [0, 0], ease.soft], [180, [0, 80], 'hold'], [L, [0, 0]]],
    size: [...swelling, [B, [420, 420], ease.both], [B + 9, [352, 494], ease.in], [B + POP, [560, 440], ease.in], [B + 25, [cover, cover], 'hold'], [B + 26, [0, 0], 'hold'], [L + SHUT - 1, [cover, cover], 'hold'], [L + GONE, [cover, cover], [0.1, 0.75, 0.3, 1]], [L + SMALL - 12, [84, 126], ease.soft], [L + SMALL, [122, 82], ease.soft], [L + SMALL + 11, [92, 109], ease.soft], [L + SMALL + 22, [100, 100]]],
    turn: [[0, 0, 'hold'], ...trembling, [B, 0]],
  }, ...body(), shine()),
  layer('held eyes', {
    in: 'held', at: [[0, [2, 2], ease.soft], [56, [2, 0], ease.soft], [216, [2, -4], 'hold'], [L, [2, 2]]],
    size: [[0, [100, 100], 'hold'], [16, [100, 100], ease.in], [20, shut, ease.out], [28, [104, 106], ease.soft], [98, [112, 116], ease.soft], [180, [122, 130], ease.soft], [212, [126, 136], 'hold'], [B, [126, 136], ease.out], [B + 8, [120, 12], 'hold'], [B + POP, [0, 0], 'hold'], [L + SMALL - 20, [0, 0], ease.out], [L + SMALL - 8, [118, 124], ease.soft], [L + SMALL + 6, [100, 100], 'hold'], [L + 102, [100, 100], ease.in], [L + 106, shut, ease.out], [L + 113, [100, 100]]],
  }, white(-17, 0), white(17, 0)),
  // They get smaller the more it gets.
  layer('held pupils', { in: 'held eyes', at: [[0, [0, 0], ease.soft], [40, [0, 0], ease.out], [52, [-4, 3], 'hold'], [92, [-4, 3], ease.out], [102, [4, 3], 'hold'], [128, [4, 3], ease.out], [138, [0, 0], 'hold'], [L, [0, 0]]] },
    ...[-17, 17].map((x) => group({ at: [x, 1], size: [[0, 100, ease.soft], [130, 100, ease.out], [142, 62, ease.soft], [212, 44, 'hold'], [L, 100]] }, pupil(0, 0)))),
  layer('cheeks', { in: 'held', at: [2, 24], size: [[0, 0, 'hold'], [84, 0, ease.out], [104, 100, ease.soft], [212, [122, 100], 'hold'], [B, 0]] }, draw('M-9 0C-5 4 5 4 9 0', { stroke: INK, width: 4 }), draw('M-15 -5C-19 -1 -19 4 -15 8M15 -5C19 -1 19 4 15 8', { stroke: DARK, width: 3 })),
]
const iris: Layer[] = [
  layer('iris', { at: [C, C], fade: [[0, 0, 'hold'], [B + 25, 100, 'hold'], [B + 86, 0, 'hold'], [L, 100, 'hold'], [L + SHUT, 0, 'hold']] },
    draw(opens.map(([t, r, a, by]): Key<string> => [t, holeAt(r, a), by]), { fill: RED }), draw(opens.map(([t, r, a, by]): Key<string> => [t, edgeAt(r, a), by]), { stroke: DARK, width: 22 })),
]
const spray = Array.from({ length: 18 }, (_, i) => {
  const a = (Math.PI * 2 * (i + loose() * 0.7)) / 18, t = B + POP - 1 + (i % 3), far = 560 + loose() * 480, r = 14 + loose() * 26
  return layer(`spray ${i}`, { from: t, to: B + 44, at: [[t, [C + Math.cos(a) * 190, C + Math.sin(a) * 190], ease.out], [B + 44, [C + Math.cos(a) * far, C + Math.sin(a) * far]]], turn: (a * 180) / Math.PI + 90, size: [[t, [90, 170], ease.out], [B + 44, [100, 120]]] }, draw(drop(r), { fill: RED }))
})

/** What is on the page behind it. */
const dusk: Key[] = [[0, 0, 'hold'], [A, 0, ease.soft], [A + 84, 90, 'hold'], [B + 86, 0, 'hold'], [L + SHUT - 1, 90, 'hold'], [L + SMALL - 24, 90, ease.soft], [L + SMALL + 22, 0]]
const sounds: Voice[] = (['charge', 'burst', 'leave'] as const).map((file) => ({ file, from: from[file], to: to[file], notes: [[from[file], to[file], 1, 0.8]] }))
export const inside = scene('inside', [SIZE, SIZE], END, [
  layer('dusk', { fade: dusk }, draw(`M0 0H${SIZE}V${SIZE}H0Z`, { fill: INK })),
  layer('way', { at: way.at, size: way.size, slots: { at: 'place', size: 'size' } }),
  ...spray, ...grown, ...iris,
], Object.fromEntries((Object.keys(from) as Part[]).map((part) => [part, [from[part], to[part]]])), sounds)

const held = (is: boolean) => flag('hold', is)
export const machine = write([
  state('empty', 'empty', [go('charge', held(true))], { autoplay: false, entryActions: [tell('empty')] }),
  state('charge', 'charge', [go('burst', over), blend('empty', 0.45, held(false))]),
  state('burst', 'burst', [go('still', over)], { entryActions: [tell('burst'), set('in', true)] }),
  state('still', 'still', [], { autoplay: false, entryActions: [tell('inside')] }),
  state('leave', 'leave', [go('gone', over)], { entryActions: [tell('leaving'), set('in', false)] }),
  state('gone', 'empty', [], { autoplay: false, entryActions: [tell('gone')] }),
], [blend('leave', 0.15, event('leave'), flag('in', true))], { hold: false, leave: 'event', in: false })
