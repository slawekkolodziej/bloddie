/**
 * The vessel inside of the drop: a vessel that goes deeper with every beat, and the song that gives the beat. Picture and
 * sound are one file, so whatever happens to its speed happens to both. `machine` puts everybody to sleep by slowing it down
 * like a record, when nobody has tapped for a while.
 */
import { AGAIN, asleep, awake, BARS, LEVEL, NIGHT, type Note } from './vessel-score.ts'
import { FALL, HUSH, SLOWER, TEMPO, UPBEAT } from './inside-times.ts'
import { type Asset, BONE, circle, DARK, draw, type Drawing, ease, group, hatch, INK, type Key, layer, luck, type Point, RED, scene, smooth, type Voice } from './lottie.ts'
import { add, crossing, event, go, machine as write, number, over, set, state, tell, wait, waited } from './machine.ts'

const SIZE = 1600, C = SIZE / 2, FPS = 120
const mix = (a: string, b: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`
export const around = (n: number, r: (a: number, i: number) => number): Point[] => Array.from({ length: n }, (_, i) => { const a = (Math.PI * 2 * i) / n; return [Math.cos(a) * r(a, i), Math.sin(a) * r(a, i)] })
/** Where the four live. */
export const HOME = { red: [560, 855], white: [1030, 640], germ: [600, 500], drop: [880, 1090] } as const satisfies Record<string, Point>

// When what is. One bar more than the song has: falling asleep takes two beats after its end, and when it begins again it does
// that in its second bar, so that the last sounds have time to end.
const beat = TEMPO.awake, slow = TEMPO.asleep
const FELL = 2, DAY = FELL + 2 * FALL.at(-1)!, DARKNESS = DAY + (BARS + 1) * 4 * beat + HUSH, END = DARKNESS + NIGHT * 4 * slow

// The vessel: rings, each larger than the next by the same factor, and each turned a little further.
const RINGS = 8, GROW = 1.6, FIRST = 50, TURN = 47
const wall = smooth(around(18, (a) => 100 * (1 + 0.035 * Math.sin(a * 3 + 1) + 0.03 * Math.sin(a * 5) + 0.015 * Math.cos(a * 2))), true)
const depth = (i: number) => mix(INK, '#45101b', Math.min(1, (i / RINGS) ** 0.8))
const any = luck(5)
/** Lines along the wall, as an engraver would cut them. */
const lines = [66, 71, 76, 81, 86, 91, 95].map((r, i) => {
  const a = 0.5 + any() * 0.3 - i * 0.05, long = 1.7 - i * 0.12 + any() * 0.3
  return [0, Math.PI * 0.95].map((far) => smooth(Array.from({ length: 9 }, (_, k): Point => { const b = a + far + (long * (far ? 0.55 : 1) * k) / 8; return [Math.cos(b) * r, Math.sin(b) * r] }))).join('')
}).join('')
const cell = (r: number): Drawing[] => [draw(circle(r), { fill: RED }), draw(hatch(circle(r), { light: [-r * 0.36, -r * 0.3], edge: r * 0.09, gap: r * 0.16, least: r * 0.1 }), { stroke: DARK, width: r * 0.06 }), draw(circle(r * 0.44), { fill: DARK })]
const passing = (a: number, r: number, size: number) => group({ at: [Math.cos(a) * r, Math.sin(a) * r], turn: (a * 180) / Math.PI, size: [62, 100] }, ...cell(size))
/** One step deeper, after which it looks as before. */
const STEP = 60
const flow: Asset = {
  id: 'flow', size: [SIZE, SIZE], frames: STEP + 2,
  layers: [
    ...Array.from({ length: RINGS }, (_, n) => RINGS - 1 - n).map((i) => layer(`ring ${i}`, {
      at: [C, C], size: [[0, FIRST * GROW ** i, ease.linear], [STEP, FIRST * GROW ** (i + 1)]], turn: [[0, i * TURN, ease.linear], [STEP, (i + 1) * TURN]],
    },
      draw(wall, { fill: [[0, depth(i), ease.linear], [STEP, depth(i + 1)]] }),
      draw(lines, { stroke: DARK, width: 0.9, alpha: 55 }),
      passing(3.7, 80, 7), passing(5.3, 73, 4.5),
      draw(wall, { stroke: DARK, width: 1.5 }))),
    layer('far', { at: [C, C], size: [[0, 52, ease.linear], [STEP, 52]] }, draw(wall, { fill: INK })),
  ],
}
/** The same in one beat of the heart. */
const pulse: Asset = {
  id: 'pulse', size: [SIZE, SIZE], frames: STEP + 2,
  layers: [layer('vessel', { pivot: [C, C], at: [C, C], size: [[0, 100, ease.out], [9, 104.5, ease.soft], [STEP - 1, 100, ease.linear], [STEP, 100]], shows: { asset: flow, time: [[0, 0, [0.3, 0.55, 0.6, 0.85]], [STEP - 0.02, STEP]] } })],
}
/** Again and again, once in every so many frames. */
const turns = (first: number, count: number, each: number, length: number): Key[] => Array.from({ length: count }, (_, i): Key[] => [[first + i * each, 0, ease.linear], [first + (i + 1) * each - 0.02, length, 'hold']]).flat()
const steps = FALL.slice(1).flatMap((t, i): Key[] => [[FELL + FALL[i]! * 2, 0, ease.linear], [FELL + t * 2 - 0.02, STEP, 'hold']])

// What rises from the four. Four beats, after which it looks as before.
const NOTES = 'M-3 0V-46L26 -54V-10', FOUR = 240
const rising = (name: string, homes: Point[], of: Drawing[], wide: number, high: number, most: number): Asset => ({
  id: name, size: [SIZE, SIZE], frames: FOUR + 2,
  layers: homes.flatMap(([x, y], i) => [0, 1].map((again) => {
    // The second half of its way is that of the one before.
    const t = (i * FOUR) / homes.length - again * FOUR, side = i % 2 ? 1 : -1
    return layer(`${name} ${i} ${again}`, { from: Math.max(0, t), to: Math.min(FOUR + 2, t + 200), at: [[t, [x + side * 70, y - 90], ease.out], [t + 200, [x + side * (70 + wide), y - 90 - high]]], turn: [[t, -14 * side, ease.soft], [t + 100, 14 * side, ease.soft], [t + 200, -8 * side]], size: [[t, 0, ease.out], [t + 36, most, ease.soft], [t + 150, most * 1.1, ease.in], [t + 199, 0]] }, ...of)
  })),
})
const tunes = rising('tune', [HOME.red, HOME.white, HOME.drop, HOME.germ].map(([x, y]) => [x, y]), [draw(NOTES, { stroke: BONE, width: 6 }), draw(circle(11, -13, 2, 8.5) + circle(11, 16, -8, 8.5), { fill: BONE })], 60, 190, 100)
const zs = rising('snore', [HOME.white, HOME.red].map(([x, y]) => [x, y]), [draw('M-14 -16H14L-14 16H14', { stroke: BONE, width: 6 })], 80, 160, 110)
/** They come once the song has begun, and rest when the drums do. */
const PLAYS: [number, number][] = [[8, 40], [48, 56], [64, 96], [104, 120]]

// The song. A sample that still sounds needs another layer to begin again.
function voices(notes: Note[], first: number, last: number, each: number, level: number): Voice[] {
  const all: (Voice & { until: number })[] = []
  for (const [beat, sample, gain, high] of notes) {
    const at = Math.round(first + beat * each), rate = 2 ** (high / 12), end = at + Math.ceil((LONG[sample]! / rate) * FPS)
    let it = all.find((voice) => voice.file === sample && voice.until <= at)
    if (!it) all.push((it = { file: sample, from: first, to: last, notes: [], until: 0 }))
    it.notes.push([at, end, rate, Math.round(gain * level * 1000) / 1000])
    it.until = end + REST
  }
  return all
}
/** Frames that a voice waits. After less, the player hears a slow way back in it and counts that as a note, of which it takes 4096. */
const REST = 12
/** Seconds. */
const LONG: Record<string, number> = { lub: 0.81, dub: 0.49, kick: 0.42, snare: 0.62, hat: 0.09, bass: 0.42, strings: 6, box: 1.7, pluck: 0.5, voice: 3.6, bell: 5, wings: 1.4, wash: 7, snore: 3.5 }
const more = awake.filter(([beat]) => beat < 4).map(([beat, ...rest]): Note => [beat + BARS * 4, ...rest])
const song = [...voices([...awake, ...more], DAY, DARKNESS - HUSH, beat, LEVEL.awake), ...voices(asleep, DARKNESS, END, slow, LEVEL.asleep)]
const count = song.reduce((sum, it) => sum + it.notes.length, 0)
if (count > 4096) throw new Error(`the player would leave out the last ${count - 4096} notes`)

const PHRASE = 8, phrases = Array.from({ length: BARS / PHRASE }, (_, i) => i), nights = Array.from({ length: NIGHT * 4 }, (_, i) => i)
const barAt = (bar: number) => DAY + bar * 4 * beat - UPBEAT
export const vessel = scene('vessel', [SIZE, SIZE], END, [
  layer('ground', { from: FELL }, draw(`M0 0H${SIZE}V${SIZE}H0Z`, { fill: depth(RINGS) })),
  layer('walls', { from: FELL, shows: { asset: pulse, time: [[0, 0, 'hold'], ...steps, ...turns(DAY, (BARS + 1) * 4, beat, STEP), ...turns(DARKNESS, NIGHT * 4, slow, STEP)] } }),
  layer('night', { from: DARKNESS, fade: [[DARKNESS, 0, ease.both], [DARKNESS + slow * 3, 58]] }, draw(`M0 0H${SIZE}V${SIZE}H0Z`, { fill: INK })),
  ...PLAYS.map(([a, b], i) => layer(`tunes ${i}`, { from: DAY + a * 4 * beat, to: DAY + b * 4 * beat, shows: { asset: tunes, time: turns(DAY + a * 4 * beat, b - a, beat * 4, FOUR) } })),
  layer('snores', { from: DARKNESS, shows: { asset: zs, time: turns(DARKNESS, NIGHT, slow * 4, FOUR) } }),
], {
  empty: [0, 1], fall: [FELL, DAY - UPBEAT], awake: [DAY, DARKNESS], asleep: [DARKNESS, END],
  ...Object.fromEntries(phrases.map((i) => [`phrase ${i}`, [barAt(i * PHRASE), barAt((i + 1) * PHRASE + (i + 1 < phrases.length ? 0 : 1))]])),
  again: [barAt(1), barAt(PHRASE)],
  ...Object.fromEntries(nights.map((i) => [`night ${i}`, [DARKNESS - (i ? UPBEAT : HUSH) + i * slow, DARKNESS - UPBEAT + (i + 1) * slow]])),
}, song, FPS)

/** Taps that wake them up, and phrases without any after which they fall asleep. */
const WAKES = 8, PATIENT = 2
/** Where the song goes on in the morning: with all of the band. */
const MORNING = [1, 1, 2, 4, 4, 6, 6, 8, 8, 9, 10, 11, 13, 13, 1]
/** The first phrase, from its second bar on, once all have been. */
const AGAIN_DAY = 15
/** Slower and slower, for so many seconds, and then on to another state. The speed changes and nothing else. */
const slower = (name: string, speeds: number[], seconds: number, then: string, first: object[]) => speeds.map((speed, i) =>
  state(`${name} ${i}`, '', [go(i + 1 < speeds.length ? `${name} ${i + 1}` : then, waited)], { speed, entryActions: [...wait(seconds / speeds.length), ...(i ? [] : first)] }))
export const machine = write([
  state('empty', 'empty', [go('fall', event('burst'))], { autoplay: false }),
  state('fall', 'fall', [go('phrase 0', over)]),
  ...[...phrases, AGAIN_DAY].flatMap((i) => {
    const next = i === AGAIN_DAY ? 1 : i + 1 < phrases.length ? i + 1 : AGAIN_DAY, segment = i === AGAIN_DAY ? 'again' : `phrase ${i}`
    return [
      state(`phrase ${i}`, segment, [go(`busy ${next}`, over, number('taps', 'GreaterThan', '$before')), go('slower 0', over, number('quiet', 'GreaterThanOrEqual', PATIENT - 1)), go(`calm ${next}`, over)], { entryActions: [set('before', '$taps'), set('morning', MORNING[i % phrases.length]!)] }),
      state(`busy ${i}`, segment, [go(`phrase ${i}`)], { entryActions: [set('quiet', 0)] }),
      state(`calm ${i}`, segment, [go(`phrase ${i}`)], { entryActions: [add('quiet', 1)] }),
    ]
  }),
  // The record stops, for as long as a bar lasts.
  ...slower('slower', SLOWER, (4 * beat) / FPS, 'stopped', [tell('sleep')]),
  state('stopped', '', [go('night 0', waited)], { autoplay: false, entryActions: [...wait(0.12), set('enough', '$taps'), add('enough', WAKES)] }),
  // In states of one beat, so that they wake up on the next one.
  ...nights.map((i) => state(`night ${i}`, `night ${i}`, [go('morning', over, number('taps', 'GreaterThanOrEqual', '$enough')), go(`night ${i + 1 < nights.length ? i + 1 : AGAIN * 4}`, over)], i ? {} : { entryActions: [tell('asleep')] })),
  crossing('morning', 'awake', [tell('awake'), set('quiet', 0)], ...[...new Set(MORNING)].map((i) => go(`phrase ${i}`, number('morning', 'Equal', i)))),
  ...slower('leaving', [0.9, 0.7, 0.5, 0.3, 0.1], 0.62, 'empty', []),
], [go('leaving 0', event('leaving'))], { taps: 0, before: 0, enough: 0, quiet: 0, morning: 1 })
export const files = [...new Set(song.map((it) => it.file))]
