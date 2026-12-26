/**
 * The vessel inside of the drop: a vessel that goes deeper with every beat, and the song that gives the beat. Picture and
 * sound are one file, and each state of `machine` is a part of it. When nobody has tapped for a while, everybody falls asleep:
 * that part slows down in itself, like a record. States that only have another speed would do that in steps that one sees.
 */
import { AGAIN, asleep, awake, BARS, LEVEL, NIGHT, type Note } from './vessel-score.ts'
import { record, samples } from './vessel-sound.ts'
import { FALL, slowed, slowedAt, STOP, TEMPO, UPBEAT } from './inside-times.ts'
import { type Asset, BONE, circle, DARK, draw, type Drawing, ease, group, hatch, INK, type Key, layer, luck, type Point, RED, scene, smooth, type Voice } from './lottie.ts'
import { add, event, go, machine as write, number, over, set, state, tell, wait, waited } from './machine.ts'

const SIZE = 1600, C = SIZE / 2, FPS = 120
const mix = (a: string, b: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`
export const around = (n: number, r: (a: number, i: number) => number): Point[] => Array.from({ length: n }, (_, i) => { const a = (Math.PI * 2 * i) / n; return [Math.cos(a) * r(a, i), Math.sin(a) * r(a, i)] })
/** Where the four live. */
export const HOME = { red: [560, 855], white: [1030, 640], germ: [600, 500], drop: [880, 1090] } as const satisfies Record<string, Point>

// When what is. One bar more than the song has: when it begins again it does that in its second bar, so that the last sounds have
// time to end. Then how it stops, the night, and four ways to wake up, as what rises then comes back only every four beats.
const beat = TEMPO.awake, slow = TEMPO.asleep, FOURTH = [0, 1, 2, 3]
const FELL = 2, DAY = FELL + 2 * FALL.at(-1)!, SLOWING = DAY + (BARS + 1) * 4 * beat
// The picture is still on its way when the record is not: up to the first beat of the night.
const CREEP = 32, DARKNESS = SLOWING + STOP + CREEP, NIGHTS = DARKNESS + NIGHT * 4 * slow
const DAWN = FOURTH.map((i) => NIGHTS + UPBEAT + i * beat), END = DAWN[3]! + beat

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
type Paint = (from: string, to?: string) => string | Key<string>[]
const cell = (r: number, paint: Paint): Drawing[] => [draw(circle(r), { fill: paint(RED) }), draw(hatch(circle(r), { light: [-r * 0.36, -r * 0.3], edge: r * 0.09, gap: r * 0.16, least: r * 0.1 }), { stroke: paint(DARK), width: r * 0.06 }), draw(circle(r * 0.44), { fill: paint(DARK) })]
const passing = (a: number, r: number, size: number, paint: Paint) => group({ at: [Math.cos(a) * r, Math.sin(a) * r], turn: (a * 180) / Math.PI, size: [62, 100] }, ...cell(size, paint))
/** One step deeper, after which it looks as before. */
const STEP = 60
/**
 * How dark the night is. The colors themselves are darker, as a dark sheet in front of everything would be one more picture to
 * draw, too much for some computers.
 */
const NIGHTLY = 0.58
/** One step of the way in, with how much of the night there is at both ends of it, from 0 to 1, and when that has come. */
const flow = (id: string, before = 0, after = before, until = STEP): Asset => {
  const paint: Paint = (from, to = from) => {
    const [first, then, last] = ([[0, before], [until, after], [STEP, after]] as const).map(([t, dark]): Key<string> => [t, mix(mix(from, to, t / STEP), INK, dark * NIGHTLY), ease.linear]) as [Key<string>, Key<string>, Key<string>]
    return first[1] === last[1] ? first[1] : until < STEP ? [first, then, last] : [first, last]
  }
  return {
    id, size: [SIZE, SIZE], frames: STEP + 2,
    layers: [
      ...Array.from({ length: RINGS }, (_, n) => RINGS - 1 - n).map((i) => layer(`ring ${i}`, {
        at: [C, C], size: [[0, FIRST * GROW ** i, ease.linear], [STEP, FIRST * GROW ** (i + 1)]], turn: [[0, i * TURN, ease.linear], [STEP, (i + 1) * TURN]],
      },
        draw(wall, { fill: paint(depth(i), depth(i + 1)) }),
        draw(lines, { stroke: paint(DARK), width: 0.9, alpha: 55 }),
        passing(3.7, 80, 7, paint), passing(5.3, 73, 4.5, paint),
        draw(wall, { stroke: paint(DARK), width: 1.5 }))),
      layer('far', { at: [C, C], size: [[0, 52, ease.linear], [STEP, 52]] }, draw(wall, { fill: INK })),
    ],
  }
}
/** The same in one beat of the heart. */
const beating = (of: Asset): Asset => ({
  id: `beating ${of.id}`, size: [SIZE, SIZE], frames: STEP + 2,
  layers: [layer('vessel', { pivot: [C, C], at: [C, C], size: [[0, 100, ease.out], [9, 104.5, ease.soft], [STEP - 1, 100, ease.linear], [STEP, 100]], shows: { asset: of, time: [[0, 0, [0.3, 0.55, 0.6, 0.85]], [STEP - 0.02, STEP]] } })],
})
const day = beating(flow('day')), night = beating(flow('night', 1)), dawn = beating(flow('dawn', 1, 0, 50))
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
/** They come once the song has begun, and rest when the drums do. But never where the song can end or go on: they would jump. */
const PLAYS: [number, number][] = [[7, 41], [47, 57], [63, 97], [103, 120.5]]
/** Comes and goes within so many frames. */
const fading = (from: number, to: number, long = beat): Key[] => [[from, 0, ease.soft], [from + long, 100, 'hold'], [to - long, 100, ease.soft], [to, 0]]
/** On the way from one frame to another while the song slows down. */
const slowly = (from: number, to: number): Key[2] => {
  const far = slowed(to) - slowed(from), third = (to - from) / 3, speed = (t: number) => 1 - t / STOP
  return [1 / 3, (speed(from) * third) / far, 2 / 3, 1 - (speed(to) * third) / far]
}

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
/**
 * The record that stops is a sound of its own: the beginning of a phrase with all of the band, and what still sounds from before it.
 * It begins so many frames before its part does. If it began with that, the player would play all of it and be late, but like
 * this it goes on in time, from its middle.
 */
const BEFORE = 2, LAST = 16 * 4, stop = record(awake.filter(([at, name]) => at > LAST - 5 && at < LAST + 2 && !['voice', 'bell', 'wings'].includes(name)).map(([at, name, gain, high]) => [at - LAST, name, gain, high]), STOP + BEFORE, beat, FPS, (frame) => slowed(frame - BEFORE))
samples.stop = [64, () => stop.channels.map((x) => x.slice())]
/** Up, and at it again. */
const wake: Note[] = [[0, 'kick', 0.42, 0], [0.25, 'snare', 0.13, 0], [0.5, 'snare', 0.18, 0]]
const song: Voice[] = [
  ...voices([...awake, ...more], DAY, SLOWING, beat, LEVEL.awake), { file: 'stop', from: SLOWING - BEFORE, to: SLOWING + STOP, notes: [[SLOWING - BEFORE, SLOWING + STOP, 1, stop.loud * LEVEL.awake]] },
  ...voices(asleep, DARKNESS, NIGHTS, slow, LEVEL.asleep), ...voices(FOURTH.flatMap((i) => wake.map(([at, ...rest]): Note => [at + i, ...rest])), DAWN[0]!, END, beat, LEVEL.awake),
]
const count = song.reduce((sum, it) => sum + it.notes.length, 0)
if (count > 4096) throw new Error(`the player would leave out the last ${count - 4096} notes`)

const PHRASE = 8, phrases = Array.from({ length: BARS / PHRASE }, (_, i) => i), nights = Array.from({ length: NIGHT * 4 }, (_, i) => i)
const barAt = (bar: number) => DAY + bar * 4 * beat - UPBEAT
/** When the second beat comes while it slows down, and where the tunes are so many frames after the first of a bar. */
const SECOND = Math.round(slowedAt(beat)), tuneAt = (far: number) => (far / (beat * 4)) * FOUR
export const vessel = scene('vessel', [SIZE, SIZE], END, [
  layer('walls', { from: FELL, to: SLOWING + SECOND, shows: { asset: day, time: [[0, 0, 'hold'], ...steps, ...turns(DAY, (BARS + 1) * 4, beat, STEP), [SLOWING, (1 - UPBEAT / beat) * STEP, slowly(0, slowedAt(0))], [SLOWING + slowedAt(0) - 0.02, STEP, 'hold'], [SLOWING + slowedAt(0), 0, slowly(slowedAt(0), SECOND)], [SLOWING + SECOND, STEP]] } }),
  // The last step takes as long as it takes. It never stands still, or that would look like a mistake.
  layer('last walls', { from: SLOWING + SECOND, to: DARKNESS, pivot: [C, C], at: [C, C], size: [[SLOWING + SECOND, 100, ease.out], [SLOWING + SECOND + 26, 103, ease.soft], [DARKNESS, 100]], shows: { asset: flow('dusk', 0, 1), time: [[SLOWING + SECOND, 0, [0.2, 0.5, 0.6, 0.9]], [DARKNESS, STEP - 0.02]] } }),
  layer('night walls', { from: DARKNESS, fade: [[DARKNESS, 100, 'hold'], ...DAWN.flatMap((t): Key[] => [[t, 0, 'hold'], [t + beat - UPBEAT, 100, 'hold']])], shows: { asset: night, time: [...turns(DARKNESS, NIGHT * 4, slow, STEP), ...DAWN.flatMap((t): Key[] => [[t - UPBEAT, (1 - UPBEAT / slow) * STEP, ease.linear], [t - 0.02, STEP, 'hold']])] } }),
  layer('first walls', { from: DAWN[0]!, fade: DAWN.flatMap((t): Key[] => [[t, 100, 'hold'], [t + beat - UPBEAT, 0, 'hold']]), shows: { asset: dawn, time: DAWN.flatMap((t): Key[] => [[t, 0, ease.linear], [t + beat - UPBEAT, (1 - UPBEAT / beat) * STEP, 'hold']]) } }),
  ...PLAYS.map(([a, b], i) => layer(`tunes ${i}`, { from: DAY + a * 4 * beat, to: DAY + b * 4 * beat, fade: fading(DAY + a * 4 * beat, DAY + b * 4 * beat), shows: { asset: tunes, time: turns(DAY + a * 4 * beat, Math.ceil(b - a), beat * 4, FOUR) } })),
  layer('last tunes', { from: SLOWING, to: SLOWING + STOP, fade: [[SLOWING, 100, 'hold'], [SLOWING + STOP * 0.3, 100, ease.soft], [SLOWING + STOP, 0]], shows: { asset: tunes, time: [[SLOWING, tuneAt(-UPBEAT) + FOUR, slowly(0, slowedAt(0))], [SLOWING + slowedAt(0) - 0.02, FOUR, 'hold'], [SLOWING + slowedAt(0), 0, slowly(slowedAt(0), STOP)], [SLOWING + STOP, tuneAt(slowed(STOP))]] } }),
  layer('first tunes', { from: NIGHTS, fade: DAWN.flatMap((t): Key[] => [[t - UPBEAT, 0, ease.soft], [t + beat - UPBEAT - 9, 100, 'hold']]), shows: { asset: tunes, time: DAWN.flatMap((t): Key[] => [[t - UPBEAT, tuneAt(-beat - UPBEAT) + FOUR, ease.linear], [t + beat - UPBEAT, tuneAt(-UPBEAT) + FOUR, 'hold']]) } }),
  layer('snores', { from: DARKNESS, fade: [[DARKNESS, 0, ease.soft], [DARKNESS + slow * 2, 100, 'hold'], ...DAWN.flatMap((t): Key[] => [[t - UPBEAT, 100, ease.soft], [t + beat / 2, 0, 'hold']])], shows: { asset: zs, time: [...turns(DARKNESS, NIGHT, slow * 4, FOUR), ...DAWN.flatMap((t, i): Key[] => { const from = ((i + 1) * slow - UPBEAT) / (slow * 4) * FOUR; return [[t - UPBEAT, from, ease.linear], [t + beat - UPBEAT, from + (beat / (slow * 4)) * FOUR, 'hold']] })] } }),
], {
  empty: [0, 1], fall: [FELL, DAY - UPBEAT], awake: [DAY, SLOWING], slowing: [SLOWING, SLOWING + STOP], asleep: [DARKNESS, NIGHTS], dawn: [DAWN[0]!, END],
  ...Object.fromEntries(phrases.map((i) => [`phrase ${i}`, [barAt(i * PHRASE), barAt((i + 1) * PHRASE + (i + 1 < phrases.length ? 0 : 1))]])),
  again: [barAt(1), barAt(PHRASE)],
  ...Object.fromEntries(nights.map((i) => [`night ${i}`, [i ? DARKNESS - UPBEAT + i * slow : SLOWING + STOP, DARKNESS - UPBEAT + (i + 1) * slow]])),
  ...Object.fromEntries(FOURTH.map((i) => [`morning ${i}`, [DAWN[i]! - UPBEAT, DAWN[i]! + beat - UPBEAT]])),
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
      state(`phrase ${i}`, segment, [go(`busy ${next}`, over, number('taps', 'GreaterThan', '$before')), go('slowing', over, number('quiet', 'GreaterThanOrEqual', PATIENT - 1)), go(`calm ${next}`, over)], { entryActions: [set('before', '$taps'), set('morning', MORNING[i % phrases.length]!)] }),
      state(`busy ${i}`, segment, [go(`phrase ${i}`)], { entryActions: [set('quiet', 0)] }),
      state(`calm ${i}`, segment, [go(`phrase ${i}`)], { entryActions: [add('quiet', 1)] }),
    ]
  }),
  state('slowing', 'slowing', [go('night 0', over)], { entryActions: [tell('sleep')] }),
  // In states of one beat, so that they wake up on the next one.
  ...nights.map((i) => state(`night ${i}`, `night ${i}`, [go(`morning ${i % 4}`, over, number('taps', 'GreaterThanOrEqual', '$enough')), go(`night ${i + 1 < nights.length ? i + 1 : AGAIN * 4}`, over)], i ? {} : { entryActions: [set('enough', '$taps'), add('enough', WAKES), tell('asleep')] })),
  ...FOURTH.map((k) => state(`morning ${k}`, `morning ${k}`, [...new Set(MORNING)].map((i) => go(`phrase ${i}`, over, number('morning', 'Equal', i))), { entryActions: [tell('awake'), set('quiet', 0)] })),
  ...slower('leaving', [0.9, 0.7, 0.5, 0.3, 0.1], 0.62, 'empty', []),
], [go('leaving 0', event('leaving'))], { taps: 0, before: 0, enough: 0, quiet: 0, morning: 1 })
export const files = [...new Set(song.map((it) => it.file))]
