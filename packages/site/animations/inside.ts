/**
 * The drop in the name of the page, from where it bursts. It takes you in: to the vessel (vessel.ts) and to the four who
 * live there (residents.ts). Leave, and it closes behind you. `machine` below says what leads where, inside-sound.ts how it sounds.
 */
import { body, drop, pupil, white } from './bloddie.ts'
import { around } from './vessel.ts'
import { MIDDLE, wayFrom } from './inside-way.ts'
import { END, from, GONE, type Part, POP, SHUT, to } from './inside-times.ts'
import { DARK, draw, ease, INK, type Key, layer, type Layer, luck, type Point, RED, scene, smooth, type Voice } from './lottie.ts'
import { blend, event, flag, go, machine as write, over, set, state, tell } from './machine.ts'
import { face, FULL, strain, sweat } from './strain.ts'

const SIZE = 1600, C = SIZE / 2
const loose = luck(21)

const way = wayFrom(MIDDLE, 100)

// From any corner to all others.
const cover = 5200, shrinks: Key[2] = [0.1, 0.75, 0.3, 1]
const A = from.charge, B = from.burst, L = from.leave
const holeAt = (r: number, spin: number) => `M-1400 -1400H1400V1400H-1400Z${smooth(around(16, (a) => r * (1 + 0.05 * Math.sin(a * 3 + spin) + 0.035 * Math.sin(a * 5 - spin))).reverse(), true)}`
const edgeAt = (r: number, spin: number) => smooth(around(16, (a) => r * (1 + 0.05 * Math.sin(a * 3 + spin) + 0.035 * Math.sin(a * 5 - spin))).reverse(), true)
const OPEN = 1320, opens: [number, number, number, Key[2]?][] = [[from.fall, 2, 0, ease.in], [B + 50, 260, 1, [0.4, 0.3, 0.7, 0.8]], [B + 84, OPEN, 2, 'hold'], [L, OPEN, 2, ease.both], [L + SHUT, 2, 0]]
// What it is in the name, and what it is where it bursts and when it is back. `from.landing` is where the name goes on with its landing.
const held = strain(A, B - A), H = from.landing
const grown: Layer[] = [
  ...sweat(A, [0, 0], { in: 'way' }, B + POP - A),
  layer('held', {
    in: 'way', pivot: [0, 50],
    // It stands on its feet, but fills the window from its middle.
    at: [[0, [0, 50], 'hold'], [B + POP, [0, 50], ease.in], [from.fall, [0, cover / 2], 'hold'], [L + GONE, [0, cover / 2], shrinks], [L + GONE + 10, [0, 50], 'hold']],
    size: [...held.size, [B, FULL, ease.both], [B + 8, [118, 168], ease.in], [B + POP, [230, 200], ease.in], [from.fall, [cover, cover], 'hold'], [B + 26, [0, 0], 'hold'], [L + SHUT - 1, [cover, cover], 'hold'], [L + GONE, [cover, cover], shrinks], [L + GONE + 10, [112, 90], ease.soft], [L + GONE + 18, [92, 110], ease.soft], [H - 3, [84, 122], ease.linear], [H + 3, [172, 26], 'hold'], [H + 5, [0, 0]]],
    turn: [...held.turn, [B, 0]],
  }, ...body()),
  layer('eyes', { in: 'held', pivot: [2, 2], at: [...held.eyesAt, [L, [2, 2], 'hold'], [L + GONE + 14, [2, 2], ease.soft], [H - 6, [2, 12]]], size: [...held.eyes, [B, [122, 128], ease.out], [B + 8, [130, 12], 'hold'], [B + POP, [0, 0], 'hold'], [L + GONE + 2, [0, 0], ease.out], [L + GONE + 12, [118, 120]]] }, white(-15, 2), white(19, 2)),
  layer('pupils', { in: 'eyes', at: [...held.pupils, [L, [0, 0], 'hold'], [L + GONE + 16, [0, 0], ease.out], [L + GONE + 22, [0, 7]]] }, pupil(-15, 3), pupil(19, 3)),
  ...face('held', A, B + POP - A),
]
const iris: Layer[] = [
  layer('iris', { at: [C, C], fade: [[0, 0, 'hold'], [from.fall, 100, 'hold'], [from.fall, 0, 'hold'], [L, 100, 'hold'], [L + SHUT, 0, 'hold']] },
    draw(opens.map(([t, r, a, by]): Key<string> => [t, holeAt(r, a), by]), { fill: RED }), draw(opens.map(([t, r, a, by]): Key<string> => [t, edgeAt(r, a), by]), { stroke: DARK, width: 22 })),
]
const spray = Array.from({ length: 18 }, (_, i) => {
  const a = (Math.PI * 2 * (i + loose() * 0.7)) / 18, t = B + POP - 1 + (i % 3), far = 560 + loose() * 480, r = 14 + loose() * 26, out = (r: number): Point => [Math.cos(a) * r, Math.sin(a) * r]
  return layer(`spray ${i}`, { in: 'way', from: t, to: B + 44, at: [[t, out(90), ease.out], [B + 44, out(far)]], turn: (a * 180) / Math.PI + 90, size: [[t, [70, 130], ease.out], [B + 44, [100, 120]]] }, draw(drop(r), { fill: RED }))
})

/** What is on the page behind it. */
const dusk: Key[] = [[0, 0, 'hold'], [L + SHUT - 1, 90, 'hold'], [L + GONE + 8, 90, ease.soft], [H, 0]]
const sounds: Voice[] = ([['charge', to.charge], ['burst', to.fall], ['leave', to.landing]] as const).map(([file, end]) => ({ file, from: from[file], to: end, notes: [[from[file], end, 1, 0.8]] }))
export const inside = scene('inside', [SIZE, SIZE], END, [
  layer('dusk', { fade: dusk }, draw(`M0 0H${SIZE}V${SIZE}H0Z`, { fill: INK })),
  layer('way', { at: way.at, size: way.size, slots: { at: 'place', size: 'size' } }),
  ...spray, ...grown, ...iris,
], Object.fromEntries((Object.keys(from) as Part[]).map((part) => [part, [from[part], to[part]]])), sounds)

const holds = (is: boolean) => flag('hold', is)
export const machine = write([
  state('empty', 'empty', [go('charge', holds(true))], { loop: true, entryActions: [tell('empty')] }),
  // Who looks at the name has seen a part of it already: `at` is where to go on.
  state('charge', 'charge', [go('burst', over), go('empty', holds(false))], { entryActions: [{ type: 'SetFrame', value: '$at' }] }),
  state('burst', 'burst', [go('fall', over)], { entryActions: [tell('burst'), set('in', true)] }),
  state('fall', 'fall', [go('still', over)], { entryActions: [tell('covered')] }),
  state('still', 'still', [], { autoplay: false, entryActions: [tell('inside')] }),
  state('leave', 'leave', [go('landing', over)], { entryActions: [tell('leaving'), set('in', false)] }),
  state('landing', 'landing', [go('gone', over)], { entryActions: [tell('landing')] }),
  state('gone', 'empty', [], { autoplay: false, entryActions: [tell('gone')] }),
], [blend('leave', 0.15, event('leave'), flag('in', true))], { hold: false, leave: 'event', in: false, at: from.charge })
