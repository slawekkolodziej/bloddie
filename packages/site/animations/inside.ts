/**
 * What is inside of the drop in the name. Hold it, and it fills until it takes you in: a vessel, four residents who
 * do not like to be poked, or do, and a way out. `machine` below says what leads where, and inside-sound.ts how it sounds.
 *
 * A state can take over from another at any moment. So all parts of it begin with the same pose, and the vessel is one beat
 * that repeats, in which everything moves to where the next one of its kind was: a blend never has far to go.
 */
import { body, drop, pupil, shine, white } from './bloddie.ts'
import { BEAT, BURP, END, FALL, from, GULP, type Part, POP, PUMP, RUN, SHUT, SMALL, to } from './inside-times.ts'
import { type Asset, BONE, circle, DARK, draw, type Drawing, ease, group, hatch, INK, type Key, layer, type Layer, luck, type Point, RED, scene, smooth, type Sound } from './lottie.ts'

const SIZE = 1600, C = SIZE / 2
const around = (n: number, r: (a: number, i: number) => number): Point[] => Array.from({ length: n }, (_, i) => { const a = (Math.PI * 2 * i) / n; return [Math.cos(a) * r(a, i), Math.sin(a) * r(a, i)] })
const mix = (a: string, b: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`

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
const flow: Asset = {
  id: 'flow', size: [SIZE, SIZE], frames: BEAT + 2,
  layers: [
    ...Array.from({ length: RINGS }, (_, n) => RINGS - 1 - n).map((i) => layer(`ring ${i}`, {
      at: [C, C], size: [[0, FIRST * GROW ** i, ease.linear], [BEAT, FIRST * GROW ** (i + 1)]], turn: [[0, i * TURN, ease.linear], [BEAT, (i + 1) * TURN]],
    },
      draw(wall, { fill: [[0, depth(i), ease.linear], [BEAT, depth(i + 1)]] }),
      draw(lines, { stroke: DARK, width: 0.9, alpha: 55 }),
      passing(3.7, 80, 7), passing(5.3, 73, 4.5),
      draw(wall, { stroke: DARK, width: 1.5 }))),
    layer('far', { at: [C, C], size: [[0, 52, ease.linear], [BEAT, 52]] }, draw(wall, { fill: INK })),
  ],
}

/** Every step it makes: when, how long, and how. */
const steps: [at: number, long: number, by: Key[2]][] = []
FALL.forEach((at, i) => { if (i) steps.push([from.burst + FALL[i - 1]!, at - FALL[i - 1]!, ease.linear]) })
const pace: Partial<Record<Part, number>> = { dance: BEAT / 2, sleep: BEAT * 2 }
for (const part of Object.keys(from) as Part[]) {
  if (part === 'charge' || part === 'burst') continue
  for (let t = from[part], long = pace[part] ?? BEAT; t < to[part]; t += long) steps.push([t, long, [0.3, 0.55, 0.6, 0.85]])
}
const time: Key[] = [[0, 0, 'hold'], ...steps.flatMap(([at, long, by]): Key[] => [[at, 0, by], [at + long - 0.02, BEAT, 'hold']])]
const beats: Key[] = steps.filter(([at]) => at >= from.inside).flatMap(([at, long]): Key[] => [[at, 100, ease.out], [at + Math.min(9, long / 4), long < BEAT ? 103 : 104.5, ease.soft], [at + long - 1, 100, ease.linear]])

// The residents. `moves` are frames from the beginning of a part, where all of them are at rest.
type Moves = Partial<Record<Part, Key[]>>
const live: Part[] = ['inside', 'further', 'red', 'drop', 'white', 'germ', 'dance', 'sleep', 'leave']
/** One property over all parts. `idle` is for those that say nothing, and lasts two beats. */
function life(rest: Key[1], idle: Key[], moves: Moves = {}, before: Key[] = []): Key[] {
  const keys = [...before]
  for (const part of live) {
    const own = moves[part], length = to[part] - from[part]
    const all = own ?? Array.from({ length: Math.ceil(length / (BEAT * 2)) }, (_, i) => idle.map(([t, v, by]): Key => [t + i * BEAT * 2, v, by])).flat()
    if (!all.length || all[0]![0] > 0) keys.push([from[part], rest, 'hold'])
    for (const [t, v, by] of all) if (t < length) keys.push([from[part] + t, v, by])
    keys.push([to[part] - 0.02, rest, 'hold'])
  }
  return keys.filter(([t], i) => !i || t > keys[i - 1]![0])
}
const add = (a: Point, x: number, y: number): Point => [a[0] + x, a[1] + y]
/** Comes flying out of the deep while one falls. */
const arrive = (at: number, home: Point): { at: Key[]; size: Key[] } => ({
  at: [[0, [C, C], 'hold'], [from.burst + at, [C, C], ease.out], [from.burst + at + 40, home, 'hold']],
  size: [[0, 0, 'hold'], [from.burst + at, [0, 0], ease.out], [from.burst + at + 30, [112, 112], ease.soft], [from.burst + at + 44, [94, 106], ease.soft], [from.burst + at + 58, [100, 100], 'hold']],
})
const stretch = (...keys: [t: number, x: number, y: number, by?: Key[2]][]): Key[] => keys.map(([t, x, y, by = ease.soft]) => [t, [x, y], by])
const breath = (by: number): Key[] => stretch([0, 100, 100], [8, 100 + by, 100 - by * 0.6], [60, 100, 100], [68, 100 + by, 100 - by * 0.6], [120, 100, 100])
/** Hops in the time of the song, on every second beat of it, `late` being one or none. */
const hops = (home: Point, high: number, late: number, side: number) => {
  const at: Key[] = [[0, home, 'hold']], size: Key[] = [[0, [100, 100], ease.both]], turn: Key[] = [[0, 0, ease.both]]
  for (let i = 0; i < 7; i++) {
    const t = 8 + i * 60 + late * 30, lean = (i % 2 ? 1 : -1) * side
    at.push([t, home, [0.2, 0.65, 0.6, 1]], [t + 15, add(home, 0, -high), [0.4, 0, 0.8, 0.35]], [t + 30, home, 'hold'])
    size.push([t - 7, [112, 84], ease.out], [t + 4, [90, 113], ease.soft], [t + 15, [100, 100], ease.soft], [t + 28, [92, 110], ease.linear], [t + 33, [118, 80], ease.out], [t + 44, [97, 104], ease.soft])
    turn.push([t, 0, ease.out], [t + 15, lean, ease.soft], [t + 30, 0, 'hold'])
  }
  size.push([472, [100, 100]])
  return { at, size, turn }
}
const shut: Point = [112, 9]
const blinks = (...at: number[]): Key[] => [[0, [100, 100], 'hold'], ...at.flatMap((t): Key[] => [[t, [100, 100], ease.in], [t + 4, shut, ease.out], [t + 11, [100, 100], 'hold']])]
const lidded: Point = [100, 0], asleep: Key[] = [[0, lidded, 'hold'], [478, lidded, 'hold']]
/** Two lids, for the night only. */
const lids = (who: string, [x, y]: Point, apart: number, wide: number) => layer(`${who} lids`, { in: who, at: [x, y] }, group({ fade: life(0, [], { sleep: [[0, 100, 'hold'], [478, 100, 'hold']] }) }, draw([-apart, apart].map((m) => `M${m - wide} 0C${m - wide * 0.5} ${wide * 0.8} ${m + wide * 0.5} ${wide * 0.8} ${m + wide} 0`).join(''), { stroke: INK, width: 5 })))
/** Ends asleep where life ends at rest, so that waking up is the blend out of it. */
const sleepy = (keys: Key[]) => keys.map(([t, v, by]): Key => (t > from.sleep && t < to.sleep ? [t, lidded, by] : [t, v, by]))

const HOME = { red: [560, 850], white: [1010, 640], germ: [600, 540], drop: [860, 1070] } as Record<'red' | 'white' | 'germ' | 'drop', Point>

// A red one, whose middle is a good drum.
const redHops = hops(HOME.red, 90, 0, 10), redCome = arrive(96, HOME.red)
const drumming: Key[] = stretch([0, 100, 100, ease.out], [3, 128, 66, ease.out], [16, 82, 122], [34, 112, 88], [38, 122, 76, ease.out], [50, 90, 112], [56, 112, 86, ease.out], [68, 94, 107], [69, 107, 92, ease.out], [84, 98, 103], [104, 100, 100])
const red: Layer[] = [
  layer('red', {
    at: life(HOME.red, [[0, HOME.red, ease.soft], [60, add(HOME.red, 6, -10), ease.soft], [120, HOME.red]], { dance: redHops.at }, redCome.at),
    size: life([100, 100], breath(3), { red: drumming, dance: redHops.size }, redCome.size),
    turn: life(0, [[0, 0, ease.soft], [30, -4, ease.soft], [90, 4, ease.soft], [120, 0]], { red: [[0, 0, ease.out], [8, -7, ease.soft], [30, 5, ease.soft], [60, -2, ease.soft], [90, 0]], dance: redHops.turn }),
  }, draw(circle(100), { fill: RED }), draw(hatch(circle(100), { light: [-34, -30], edge: 8, gap: 9 }), { stroke: DARK, width: 3 }), draw(smooth([[-80, -8], [-68, -44], [-42, -70]]), { stroke: BONE, width: 4 })),
  layer('skin', { in: 'red', at: [0, 16], size: life([100, 100], [], { red: stretch([0, 100, 100, ease.out], [3, 72, 60, ease.out], [14, 128, 134], [30, 88, 86], [38, 80, 74, ease.out], [48, 114, 118], [57, 90, 86, ease.out], [67, 107, 109], [84, 100, 100]) }) },
    draw(circle(45), { fill: DARK }), draw(circle(37), { stroke: RED, width: 3 }), draw(circle(26), { stroke: RED, width: 3, alpha: 60 })),
  layer('red eyes', { in: 'red', at: life([0, -60], [], { red: [[0, [0, -60], ease.out], [5, [0, -48], ease.out], [18, [0, -70], ease.soft], [40, [0, -60]]], dance: [[0, [0, -60], ease.soft], [120, [-5, -62], ease.soft], [240, [5, -62], ease.soft], [360, [-5, -62], ease.soft], [478, [0, -60]]] }), size: sleepy(life([100, 100], blinks(76), { inside: blinks(70, 82, 300), further: blinks(180, 400), red: stretch([0, 100, 100, ease.out], [3, 126, 20, ease.out], [16, 124, 130], [70, 118, 124], [90, 100, 100]), sleep: asleep })) },
    white(-19, 0, 14), white(19, 0, 14), pupil(-17, 2, 7), pupil(21, 2, 7)),
  lids('red', [0, -58], 19, 11),
]

// A white one. It works at the door.
const whiteHops = hops(HOME.white, 60, 1, 6), whiteCome = arrive(82, HOME.white)
const bumps = Array.from({ length: 11 }, (_, i) => { const a = (Math.PI * 2 * i) / 11; return circle(28 + (i % 3) * 6, Math.cos(a) * 82, Math.sin(a) * 82) }).join('')
/** Where they run, over the time of the chase: the germ, and the other one a little behind and on shorter ways. */
const lap = (k: number, wide: number): Point => { const a = -2.42 + k * Math.PI * 2; return [C + Math.cos(a) * 300 * wide, C + 10 + Math.sin(a) * 390 * wide] }
const run = (start: Point, late: number, wide: number, end: number, laps: number): Key[] => {
  const count = 12, first = lap(0, wide)
  return [[0, start, 'hold'], [RUN - 8 + late, start, ease.both], ...Array.from({ length: count + 1 }, (_, i): Key => { const k = i / count; const p = lap(k * laps, wide), near = Math.min(1, k * 4); return [RUN + 8 + late + (end - RUN - 8 - late) * k, [start[0] + (p[0] - start[0]) * near + (first[0] - p[0]) * 0, start[1] + (p[1] - start[1]) * near], ease.linear] })]
}
const LAPS = 1.62
const meet = lap(LAPS, 0.94)
const germRun = run(HOME.germ, 0, 1, GULP, LAPS), whiteRun = run(HOME.white, 10, 0.94, GULP, LAPS)
const whiteLayers: Layer[] = [
  layer('white', {
    at: life(HOME.white, [[0, HOME.white, ease.soft], [60, add(HOME.white, -4, -8), ease.soft], [120, HOME.white]], {
      white: [[0, HOME.white, ease.out], [10, add(HOME.white, -14, 6), ease.soft], [46, add(HOME.white, -14, 6), ease.both], [62, HOME.white]],
      germ: [...whiteRun, [GULP + 12, add(meet, -8, -14), ease.both], [BURP - 14, HOME.white]], dance: whiteHops.at,
    }, whiteCome.at),
    size: life([100, 100], breath(2.4), {
      white: stretch([0, 100, 100, ease.out], [4, 112, 90, ease.out], [12, 104, 108], [16, 116, 92, ease.out], [34, 106, 106], [60, 100, 100], [73, 97, 104, ease.out], [77, 107, 94], [88, 100, 100], [96, 98, 103]),
      germ: stretch([0, 100, 100], [RUN, 96, 105], [GULP - 10, 90, 112, ease.in], [GULP, 124, 92, ease.out], [GULP + 10, 92, 114], [GULP + 22, 116, 106], [BURP - 16, 114, 108], [BURP - 4, 122, 96, ease.out], [BURP + 4, 84, 118, ease.out], [BURP + 16, 108, 94], [BURP + 34, 100, 100]),
      dance: whiteHops.size,
    }, whiteCome.size),
    turn: life(0, [[0, 0, ease.soft], [40, 3, ease.soft], [90, -2, ease.soft], [120, 0]], {
      germ: [[0, 0, ease.soft], [RUN + 14, 10, ease.soft], ...Array.from({ length: 6 }, (_, i): Key => [RUN + 34 + i * 20, i % 2 ? 10 : -10, ease.soft]), [GULP, 0]],
      white: [[0, 0, ease.out], [12, -6, ease.soft], [40, -6, ease.both], [58, 0]], dance: whiteHops.turn,
    }),
  }, draw(bumps, { fill: BONE }), draw(circle(90), { fill: BONE }), draw(hatch(circle(104), { light: [-32, -28], edge: 2, gap: 10 }), { stroke: '#c9b6aa', width: 3 })),
  // What it thinks, behind what it wears.
  layer('white eyes', { in: 'white', at: [-6, -20], size: sleepy(life([100, 100], [], { sleep: asleep })) },
    draw(circle(9, -26, 2, 11), { fill: INK }), draw(circle(9, 26, 2, 11), { fill: INK }), draw(circle(3, -23, -3), { fill: BONE }), draw(circle(3, 29, -3), { fill: BONE }),
    draw('M-44 -19L-13 -10M44 -19L13 -10', { stroke: INK, width: 6 })),
  layer('glasses', {
    in: 'white',
    at: life([-6, -20], [], {
      white: [[0, [-6, -20], ease.out], [10, [-4, 14], 'hold'], [44, [-4, 14], ease.in], [49, [-6, -23], ease.out], [56, [-6, -20]]],
      germ: [[0, [-6, -20], 'hold'], [GULP + 8, [-6, -20], ease.out], [GULP + 18, [-6, -12], ease.soft], [BURP, [-6, -12], ease.out], [BURP + 4, [-6, -46], ease.fall], [BURP + 18, [-6, -20]]],
      sleep: [[0, [-6, -2], 'hold'], [478, [-6, -2], 'hold']],
    }),
    turn: life(0, [], { white: [[0, 0, ease.out], [10, -5, 'hold'], [44, -5, ease.in], [49, 0]], germ: [[0, 0, 'hold'], [BURP, 0, ease.out], [BURP + 5, 12, ease.soft], [BURP + 18, 0]], sleep: [[0, 6, 'hold'], [478, 6, 'hold']] }),
  }, draw('M-56 -20H56L54 -6C52 15 44 22 30 22C15 22 8 14 5 -4H-5C-8 14 -15 22 -30 22C-44 22 -52 15 -54 -6Z', { fill: INK }), draw('M-44 -8L-32 10M-34 -9L-26 3M18 -8L30 10M28 -9L36 3', { stroke: '#6b625d', width: 4 })),
  layer('mouth', {
    in: 'white', at: [-6, 38],
    size: life([100, 100], [], { white: stretch([0, 100, 100, ease.out], [3, 70, 170, ease.out], [11, 100, 100], [14, 74, 230, ease.out], [34, 100, 100, 'hold'], [74, 100, 100, ease.out], [78, 60, 190], [84, 100, 100], [85, 60, 190], [92, 100, 100]), germ: stretch([0, 100, 100, 'hold'], [GULP - 16, 100, 100, ease.out], [GULP - 3, 190, 760, ease.in], [GULP + 3, 70, 60], [BURP - 2, 70, 60, ease.out], [BURP + 3, 150, 560], [BURP + 24, 120, 380], [BURP + 34, 100, 100]) }),
  }, draw(circle(14, 0, 0, 3.2), { fill: INK })),
]

// The one that is not on the list.
const germCome = arrive(110, HOME.germ), germHops = hops(HOME.germ, 120, 1, -24)
const spikes = Array.from({ length: 10 }, (_, i) => (Math.PI * 2 * i) / 10)
const germ: Layer[] = [
  layer('germ', {
    at: life(HOME.germ, [[0, HOME.germ, ease.soft], [30, add(HOME.germ, 9, 5), ease.soft], [60, add(HOME.germ, -2, -9), ease.soft], [90, add(HOME.germ, -10, 3), ease.soft], [120, HOME.germ]], {
      germ: [...germRun, [GULP + 1, meet, 'hold'], [BURP - 1, add(HOME.white, -10, 30), 'hold'], [BURP + 1, add(HOME.white, -10, 30), ease.out], [BURP + 30, HOME.germ]], dance: germHops.at,
    }, germCome.at),
    size: life([100, 100], breath(4), {
      germ: stretch([0, 100, 100, ease.out], [4, 76, 134, ease.out], [16, 122, 124], [RUN, 108, 92], [RUN + 16, 100, 100], [GULP - 12, 100, 100, ease.in], [GULP, 30, 30, 'hold'], [GULP + 1, 0, 0, 'hold'], [BURP, 0, 0, ease.out], [BURP + 12, 110, 110], [BURP + 34, 92, 106], [BURP + 48, 100, 100]),
      dance: germHops.size,
    }, germCome.size),
    turn: life(0, [[0, 0, ease.soft], [60, 12, ease.soft], [120, 0]], { germ: [[0, 0, ease.linear], [2, -7, ease.linear], [5, 7, ease.linear], [8, -7, ease.linear], [11, 7, ease.linear], [14, -5, ease.linear], [18, 0, ease.both], ...Array.from({ length: 10 }, (_, i): Key => [RUN + i * 16, i % 2 ? 16 : -16, ease.soft]), [GULP, 0, 'hold'], [BURP, -400, ease.out], [BURP + 48, 0]], dance: germHops.turn }),
  },
    draw(spikes.map((a) => `M${Math.cos(a) * 34} ${Math.sin(a) * 34}L${Math.cos(a) * 54} ${Math.sin(a) * 54}`).join(''), { stroke: RED, width: 4 }), draw(spikes.map((a) => circle(8, Math.cos(a) * 58, Math.sin(a) * 58)).join(''), { fill: RED }),
    draw(circle(42), { fill: DARK }), draw(hatch(circle(42), { light: [-14, -12], gap: 8, edge: 4 }), { stroke: RED, width: 3 })),
  layer('germ eyes', { in: 'germ', at: life([-2, -4], [], { inside: [[0, [-2, -4], 'hold'], [90, [-2, -4], ease.out], [98, [6, -4], 'hold'], [200, [6, -4], ease.out], [208, [-9, -2], 'hold'], [330, [-9, -2], ease.out], [340, [-2, -4]]] }), size: sleepy(life([100, 100], blinks(50), { germ: stretch([0, 100, 100, ease.out], [4, 140, 146], [GULP, 140, 146], [BURP + 40, 130, 134], [BURP + 50, 100, 100]), sleep: asleep })) },
    white(-14, 0, 11), white(14, 0, 11), pupil(-12, 2, 5), pupil(16, 2, 5), draw('M-24 -20L-8 -14M24 -20L8 -14', { stroke: INK, width: 5 })),
  lids('germ', [-2, -4], 14, 9),
]

// Bloddie's cousin, on holiday.
const dropCome = arrive(68, HOME.drop), dropHops = hops(HOME.drop, 130, 0, 14)
const floats: Key[] = [[0, HOME.drop, ease.soft], [60, add(HOME.drop, -8, -12), ease.soft], [120, HOME.drop]]
const giggle: Key[] = [[0, 0, ease.out], ...[-9, 9, -9, 8, -8, 7, -6, 5].map((a, i): Key => [5 + i * 8, a, ease.soft]), [76, 0]]
const ring = (half: 'back' | 'front'): Drawing[] => {
  const d = half === 'back' ? 'M-60 0C-60 -11 -33 -19 0 -19C33 -19 60 -11 60 0' : 'M-60 0C-60 11 -33 19 0 19C33 19 60 11 60 0'
  const stripes = half === 'back' ? 'M-41 -14L-31 -16M31 -16L41 -14' : 'M-46 12L-33 16M-7 19H7M33 16L46 12'
  return [draw(d, { stroke: BONE, width: 27 }), draw(stripes, { stroke: RED, width: 27, cap: 'butt' })]
}
const dropPlace = {
  at: life(HOME.drop, floats, { drop: [[0, HOME.drop, ease.out], [6, add(HOME.drop, 0, 14), ease.soft], [26, add(HOME.drop, 0, -16), ease.soft], [70, HOME.drop]], dance: dropHops.at }, dropCome.at),
  size: life([100, 100], breath(2), { drop: stretch([0, 100, 100, ease.out], [4, 116, 82, ease.out], [16, 94, 108], [28, 106, 94], [40, 96, 105], [54, 104, 97], [72, 100, 100]), dance: dropHops.size }, dropCome.size),
  turn: life(0, [[0, 0, ease.soft], [30, 5, ease.soft], [90, -5, ease.soft], [120, 0]], { drop: giggle, dance: dropHops.turn }),
}
const big: Omit<Layer, 'name' | 'of'> = { size: 150 }
const guest: Layer[] = [
  layer('ring back', { ...dropPlace }, group({ at: [0, 44], ...big }, ...ring('back'))),
  layer('drop', { ...dropPlace }, group(big, ...body(), shine())),
  layer('ring front', { ...dropPlace }, group({ at: [0, 44], ...big }, ...ring('front'))),
  layer('drop eyes', {
    in: 'drop', at: [3, -8],
    size: sleepy(life([100, 100], blinks(96), { inside: blinks(130, 142, 390), further: blinks(60, 250), drop: [[0, [100, 100], ease.out], [5, [116, 16], 'hold'], [66, [116, 16], ease.out], [76, [100, 100]]], sleep: asleep })),
  }, group(big, white(-17, 0), white(17, 0), pupil(-14, 1), pupil(20, 1))),
  lids('drop', [3, -8], 25, 14),
]

const loose = luck(21)
const bubbles = (part: Part, at: number, count: number, [x, y]: Point, wide: number) => Array.from({ length: count }, (_, i) => {
  const t = from[part] + at + i * 5, r = 6 + loose() * 11, side = (loose() * 2 - 1) * wide
  return layer(`bubble ${part} ${i}`, { from: t, to: Math.min(to[part], t + 58), at: [[t, [x + side * 0.4, y], ease.out], [t + 58, [x + side, y - 190 - loose() * 160]]], size: [[t, 0, ease.out], [t + 12, 100, ease.soft], [t + 50, 92, ease.in], [t + 57, 0]] }, draw(circle(r), { stroke: BONE, width: 3 }), draw(smooth([[-r * 0.55, -r * 0.1], [-r * 0.4, -r * 0.42], [-r * 0.1, -r * 0.58]]), { stroke: BONE, width: 2.5 }))
})
const NOTE = 'M-3 0V-46L26 -54V-10'
const notes = Array.from({ length: 12 }, (_, i) => {
  const t = from.dance + 10 + i * 36, home = [HOME.red, HOME.white, HOME.drop, HOME.germ][i % 4]!, side = i % 2 ? 1 : -1
  return layer(`note ${i}`, { from: t, to: Math.min(to.dance, t + 70), at: [[t, add(home, side * 60, -80), ease.out], [t + 70, add(home, side * 120, -270)]], turn: [[t, -14 * side, ease.soft], [t + 35, 14 * side, ease.soft], [t + 70, -8 * side]], size: [[t, 0, ease.out], [t + 12, 120, ease.soft], [t + 52, 104, ease.in], [t + 69, 0]] },
    draw(NOTE, { stroke: BONE, width: 6 }), draw(circle(11, -13, 2, 8.500) + circle(11, 16, -8, 8.500), { fill: BONE }))
})
const zs = Array.from({ length: 6 }, (_, i) => {
  const t = from.sleep + 20 + i * 72, home = i % 2 ? HOME.white : HOME.red
  return layer(`z ${i}`, { from: t, to: Math.min(to.sleep, t + 110), at: [[t, add(home, 70, -80), ease.out], [t + 110, add(home, 140, -230)]], turn: [[t, -16, ease.soft], [t + 110, 12]], size: [[t, 0, ease.out], [t + 24, 80, ease.soft], [t + 80, 130, ease.in], [t + 109, 0]] }, draw('M-14 -16H14L-14 16H14', { stroke: BONE, width: 6 }))
})

// The drop that one holds. Around it there is nothing: the page shows through.
const filled = [100, 135, 175, 220, 268, 318, 368, 420]
const swelling: Key[] = [[0, [100, 100], 'hold'], ...PUMP.flatMap((t, i): Key[] => { const a = filled[i]!, b = filled[i + 1]!, k = i / 7; return [[t, [a, a], ease.out], [t + 7, [b * (1.09 + k * 0.03), b * (0.95 - k * 0.03)], ease.soft], [t + 18 - i, [b * 0.98, b * 1.03], ease.soft]] })]
const cover = 4200
const B = from.burst, L = from.leave
const holeAt = (r: number, spin: number) => `M-1400 -1400H1400V1400H-1400Z${smooth(around(16, (a) => r * (1 + 0.05 * Math.sin(a * 3 + spin) + 0.035 * Math.sin(a * 5 - spin))).reverse(), true)}`
const edgeAt = (r: number, spin: number) => smooth(around(16, (a) => r * (1 + 0.05 * Math.sin(a * 3 + spin) + 0.035 * Math.sin(a * 5 - spin))).reverse(), true)
const OPEN = 1320, opens: [number, number, number, Key[2]?][] = [[B + 25, 2, 0, ease.in], [B + 50, 260, 1, [0.4, 0.3, 0.7, 0.8]], [B + 84, OPEN, 2, 'hold'], [L, OPEN, 2, ease.both], [L + SHUT, 2, 0]]
const trembling = Array.from({ length: 34 }, (_, i): Key => [110 + i * 3, (i % 2 ? 1 : -1) * ((i / 34) ** 2) * 2.6, ease.linear])
const grown: Layer[] = [
  ...PUMP.slice(1).map((t, i) => layer(`wave ${i}`, { from: t, to: t + 50, at: [C, C], size: [[t, filled[i + 2]! * 0.62, ease.out], [t + 50, filled[i + 2]! * 1.35]], fade: [[t, 70, ease.out], [t + 50, 0]] }, draw(circle(100), { stroke: DARK, width: 1.2 }))),
  layer('held', {
    at: [[0, [C, C], ease.soft], [180, [C, C + 80], 'hold'], [L, [C, C]]],
    size: [...swelling, [B, [420, 420], ease.both], [B + 9, [352, 494], ease.in], [B + POP, [560, 440], ease.in], [B + 25, [cover, cover], 'hold'], [B + 26, [0, 0], 'hold'], [L + SHUT - 1, [cover, cover], [0.1, 0.75, 0.3, 1]], [L + SMALL - 12, [84, 126], ease.soft], [L + SMALL, [122, 82], ease.soft], [L + SMALL + 11, [92, 109], ease.soft], [L + SMALL + 22, [100, 100]]],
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
const visible: Key[] = [[0, 0, 'hold'], [B + 25, 100, 'hold'], [L + SHUT, 0, 'hold']]
const dark: Key[] = [[0, 0, 'hold'], ...(['sleep'] as const).flatMap((it): Key[] => [[from[it], 58, 'hold'], [to[it], 0, 'hold']])]

const sounds: Sound[] = [
  ...(['charge', 'burst', 'red', 'drop', 'white', 'germ', 'dance', 'sleep', 'leave'] as const).map((part) => ({ file: `${part}.mp3`, from: from[part], to: to[part] })),
  { file: 'stream.mp3', from: from.inside, to: to.further },
]
export const inside = scene('inside', [SIZE, SIZE], END, [
  layer('ground', { fade: visible }, draw(`M0 0H${SIZE}V${SIZE}H0Z`, { fill: depth(RINGS) })),
  layer('vessel', { pivot: [C, C], at: [C, C], size: beats, fade: visible, shows: { asset: flow, time } }),
  layer('night', { fade: dark }, draw(`M0 0H${SIZE}V${SIZE}H0Z`, { fill: INK })),
  ...[...germ, ...red, ...guest, ...whiteLayers].map((it) => ({ ...it, fade: visible })),
  ...bubbles('drop', 8, 7, add(HOME.drop, 0, 90), 150), ...bubbles('germ', BURP + 4, 5, HOME.white, 90), ...bubbles('inside', 200, 4, [C + 60, 1250], 60), ...bubbles('further', 420, 4, [620, 1200], 60),
  ...notes, ...zs,
  ...spray, ...grown, ...iris,
], Object.fromEntries([['empty', [0, 1]], ...(Object.keys(from) as Part[]).map((part) => [part, [from[part], to[part]]])]), sounds)

// What leads where. https://dotlottie.io/spec/2.0/#state-machines
const flag = (inputName: string, compareTo: boolean) => ({ type: 'Boolean', inputName, conditionType: 'Equal', compareTo })
const event = (inputName: string) => ({ type: 'Event', inputName })
const go = (toState: string, ...guards: object[]) => ({ type: 'Transition', toState, guards })
const blend = (toState: string, duration: number, ...guards: object[]) => ({ type: 'Tweened', toState, duration, easing: [0.3, 0, 0.3, 1], guards })
const set = (inputName: string, value: boolean) => ({ type: 'SetBoolean', inputName, value })
const tell = (value: string) => ({ type: 'FireCustomEvent', value })
const residents = ['red', 'white', 'germ', 'drop'] as const
const state = (name: string, transitions: object[], more: object = {}) => ({ type: 'PlaybackState', name, animation: '', segment: name, autoplay: true, loop: false, transitions, ...more })
export const machine = {
  initial: 'empty',
  inputs: [
    // From the page: whether it is held, and that somebody wants to get out.
    { type: 'Boolean', name: 'hold', value: false }, { type: 'Event', name: 'leave' },
    ...residents.map((name) => ({ type: 'Event', name })),
    { type: 'Event', name: 'over' },
    { type: 'Boolean', name: 'awake', value: false }, { type: 'Boolean', name: 'inside', value: false },
    ...residents.map((name) => ({ type: 'Boolean', name: `met ${name}`, value: false })),
  ],
  states: [
    { type: 'GlobalState', name: 'anywhere', animation: '', transitions: [blend('leave', 0.2, event('leave'), flag('inside', true)), ...residents.map((name) => blend(name, 0.12, event(name), flag('awake', true)))] },
    state('empty', [go('charge', flag('hold', true))], { autoplay: false, entryActions: [tell('empty')] }),
    state('charge', [go('burst', event('over')), blend('empty', 0.45, flag('hold', false))]),
    state('burst', [go('inside', event('over'))], { entryActions: [tell('burst'), set('inside', true)] }),
    state('inside', [go('further', event('over'))], { entryActions: [set('awake', true)] }),
    // Nobody has poked anybody for sixteen seconds.
    state('further', [blend('sleep', 0.9, event('over'))]),
    ...residents.map((name) => state(name, [go('dance', event('over'), ...residents.map((it) => flag(`met ${it}`, true))), go('inside', event('over'))], { entryActions: [set(`met ${name}`, true)] })),
    state('dance', [go('inside', event('over'))], { entryActions: [tell('dance'), ...residents.map((name) => set(`met ${name}`, false))] }),
    state('sleep', residents.map((name) => blend('inside', 0.35, event(name))), { loop: true, entryActions: [set('awake', false)] }),
    state('leave', [], { entryActions: [set('awake', false), set('inside', false)] }),
  ],
  interactions: [
    ...['charge', 'burst', 'inside', 'further', ...residents, 'dance'].map((stateName) => ({ type: 'OnComplete', stateName, actions: [{ type: 'Fire', inputName: 'over' }] })),
    { type: 'OnComplete', stateName: 'leave', actions: [tell('gone')] },
    ...residents.map((layerName) => ({ type: 'PointerDown', layerName, actions: [{ type: 'Fire', inputName: layerName }] })),
  ],
}
