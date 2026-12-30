/**
 * The four inside of the drop: a red blood cell that is a drum, a white one that works at the door, a germ that is not on the
 * list, and Bloddie's cousin on holiday. Each one is a file of its own with a sound and a mind of its own, so all of them can
 * be tapped at once. They nod when somebody tells them that there is a beat.
 */
import { body, pupil, shine, white } from './bloddie.ts'
import { pads } from './vessel-score.ts'
import { EARLY, LOUD, NOTE, noteOf, TOUCH, TURNS } from './inside-times.ts'
import { type Asset, BONE, circle, DARK, draw, type Drawing, ease, group, hatch, INK, type Key, layer, type Layer, type Point, RED, scene, smooth, type Voice } from './lottie.ts'
import { add, crossing, event, flag, go, machine as write, number, over, set, state, tell, wait, waited } from './machine.ts'

export const BOX = 340
export type Who = keyof typeof pads

// What each of them can do, one after the other.
const parts = { arrive: 170, left: 36, right: 36, blink: 36, breathe: 66, doze: 150, leave: 30, hit: 52, stir: 52, peek: 52 }
type Part = keyof typeof parts
let sum = 0
const at = Object.fromEntries(Object.entries(parts).map(([name, long]) => { const t = sum; sum += long; return [name, t] })) as Record<Part, number>
const dark: Part[] = ['breathe', 'stir', 'peek']
type Moves = Partial<Record<Part, Key[]>>
/** One property over all parts, `rest` where a part says nothing. All of them begin and end there, or asleep. */
function life(rest: Key[1], moves: Moves): Key[] {
  const keys: Key[] = []
  for (const part of Object.keys(parts) as Part[]) {
    const own = moves[part] ?? [[0, rest, 'hold']]
    if (own[0]![0] > 0) keys.push([at[part], rest, 'hold'])
    for (const [t, v, by] of own) if (t < parts[part]) keys.push([at[part] + t, v, by])
    // Holds its last frame, and does not lean towards the next part.
    keys[keys.length - 1]![2] = 'hold'
  }
  return keys
}
const stretch = (...keys: [t: number, x: number, y: number, by?: Key[2]][]): Key[] => keys.map(([t, x, y, by = ease.soft]) => [t, [x, y], by])

/** How the body moves. `high` is how far it hops, `heavy` how much it gives way, `late` when it comes out of the deep. */
function moves(home: Point, high: number, heavy: number, lean: number, late: number) {
  const up = (y: number): Point => [home[0], home[1] - y], h = heavy
  const hop: Key[] = [[0, home, 'hold'], [3, home, [0.2, 0.65, 0.6, 1]], [15, up(high), [0.4, 0, 0.8, 0.35]], [27, home]]
  const nod = stretch([0, 100 + h, 100 - h, ease.out], [6, 100 - h * 0.6, 100 + h * 0.7], [15, 100, 100], [26, 100 - h * 0.4, 100 + h * 0.5, ease.linear], [29, 100 + h * 0.8, 100 - h * 0.8, ease.out], [35, 100, 100])
  const breath = stretch([0, 100, 100], [26, 100 + h * 0.3, 100 + h * 0.35], [65, 100, 100])
  const turned = (a: number): Key[] => [[0, 0, ease.out], [15, a, ease.soft], [35, 0]]
  return {
    at: life(home, { left: hop, right: hop, blink: hop, stir: [[0, home, ease.out], [9, up(high * 0.3), ease.soft], [40, home]] }),
    size: life([100, 100], {
      arrive: [[0, [0, 0], 'hold'], [late, [0, 0], ease.out], [late + 30, [112, 112], ease.soft], [late + 44, [94, 106], ease.soft], [late + 58, [100, 100]]],
      left: nod, right: nod, blink: nod, breathe: breath,
      doze: stretch([0, 100, 100], [30, 100 + h * 0.5, 100 - h * 0.6], [70, 100, 100], [115, 100 + h * 0.4, 100 - h * 0.5], [149, 100, 100]),
      leave: [[0, [100, 100], ease.out], [6, [110, 110], ease.in], [24, [0, 0]]],
      stir: stretch([0, 100 + h * 0.8, 100 - h, ease.out], [9, 100 - h * 0.3, 100 + h * 0.4], [24, 100 + h * 0.2, 100 - h * 0.2], [44, 100, 100]),
      peek: stretch([0, 100, 100, ease.out], [5, 100 + h * 0.4, 100 - h * 0.4], [22, 100, 100]),
    }),
    turn: life(0, { left: turned(-lean), right: turned(lean), doze: [[0, 0, ease.soft], [60, lean * 0.5, ease.soft], [149, 0]], stir: [[0, 0, ease.out], [8, lean * 0.4, ease.soft], [44, 0]] }),
  }
}
/** What one says when it is hit: the same of everything, in its own way. */
const hit = <T extends { at: Key[]; size: Key[]; turn: Key[] }>(all: T, own: Partial<Record<'at' | 'size' | 'turn', Key[]>>): T => {
  const last = at.hit + parts.hit
  const instead = (keys: Key[], mine?: Key[]) => (mine ? [...keys.filter(([t]) => t < at.hit), ...mine.map(([t, v, by], i): Key => [at.hit + t, v, i < mine.length - 1 ? by : 'hold']), ...keys.filter(([t]) => t >= last)] : keys)
  return { ...all, at: instead(all.at, own.at), size: instead(all.size, own.size), turn: instead(all.turn, own.turn) }
}
const lidded: Point = [100, 0], shut: Point = [112, 9]
/** Open by day. When it is touched asleep, it looks who that was. */
const eyes = (own: Key[]) => life([100, 100], {
  blink: [[0, [100, 100], 'hold'], [16, [100, 100], ease.in], [20, shut, ease.out], [27, [100, 100]]],
  doze: [[0, [100, 100], ease.soft], [34, [100, 46], ease.soft], [52, [100, 78], ease.soft], [92, [100, 28], ease.soft], [104, [100, 44], ease.soft], [130, lidded]],
  breathe: [[0, lidded, 'hold']], stir: [[0, lidded, 'hold']],
  peek: [[0, lidded, ease.out], [5, [104, 62], ease.soft], [24, [104, 54], ease.in], [32, lidded]], hit: own,
})
const lids = ([x, y]: Point, apart: number, wide: number, by = 1) => layer('lids', { in: 'body', at: [x, y] }, group({ size: by * 100, fade: life(0, { doze: [[0, 0, 'hold'], [124, 100]], ...Object.fromEntries(dark.map((part) => [part, part === 'peek' ? [[0, 100, 'hold'], [3, 0, 'hold'], [30, 100, 'hold']] : [[0, 100, 'hold']]])) }) }, draw([-apart, apart].map((m) => `M${m - wide} 0C${m - wide * 0.5} ${wide * 0.8} ${m + wide * 0.5} ${wide * 0.8} ${m + wide} 0`).join(''), { stroke: INK, width: 5 })))

const M = BOX / 2, middle: Point = [M, M], low: Point = [M, M + 38]
const drumming = stretch([0, 128, 66, ease.out], [12, 84, 120], [24, 110, 90], [36, 96, 105], [50, 100, 100])
const red: Layer[] = [
  layer('body', hit(moves(middle, 30, 9, 5, 28), { size: drumming, turn: [[0, -7, ease.soft], [22, 5, ease.soft], [50, 0]] }),
    draw(circle(100), { fill: RED }), draw(hatch(circle(100), { light: [-34, -30], edge: 8, gap: 9 }), { stroke: DARK, width: 3 }), draw(smooth([[-80, -8], [-68, -44], [-42, -70]]), { stroke: BONE, width: 4 })),
  layer('skin', { in: 'body', at: [0, 16], size: life([100, 100], { hit: stretch([0, 72, 60, ease.out], [10, 128, 134], [22, 88, 86], [34, 107, 109], [50, 100, 100]), stir: stretch([0, 90, 84, ease.out], [12, 106, 108], [40, 100, 100]) }) },
    draw(circle(45), { fill: DARK }), draw(circle(37), { stroke: RED, width: 3 }), draw(circle(26), { stroke: RED, width: 3, alpha: 60 })),
  layer('eyes', { in: 'body', at: life([0, -60], { hit: [[0, [0, -48], ease.out], [14, [0, -70], ease.soft], [40, [0, -60]]] }), size: eyes(stretch([0, 126, 20, ease.out], [12, 124, 130], [40, 100, 100])) },
    white(-19, 0, 14), white(19, 0, 14), pupil(-17, 2, 7), pupil(21, 2, 7)),
  lids([0, -58], 19, 11),
]

const bumps = Array.from({ length: 11 }, (_, i) => { const a = (Math.PI * 2 * i) / 11; return circle(28 + (i % 3) * 6, Math.cos(a) * 82, Math.sin(a) * 82) }).join('')
const bouncer: Layer[] = [
  layer('body', hit(moves(middle, 20, 7, 3, 14), { size: stretch([0, 114, 90, ease.out], [8, 98, 106], [20, 106, 97], [50, 100, 100]), turn: [[0, 0, ease.out], [8, -6, ease.soft], [30, -4, ease.soft], [50, 0]] }),
    draw(bumps, { fill: BONE }), draw(circle(90), { fill: BONE }), draw(hatch(circle(104), { light: [-32, -28], edge: 2, gap: 10 }), { stroke: '#c9b6aa', width: 3 })),
  // What it thinks, behind what it wears.
  layer('eyes', { in: 'body', at: [-6, -20], size: eyes([[0, [100, 100], 'hold']]) },
    draw(circle(9, -26, 2, 11), { fill: INK }), draw(circle(9, 26, 2, 11), { fill: INK }), draw(circle(3, -23, -3), { fill: BONE }), draw(circle(3, 29, -3), { fill: BONE }),
    draw('M-44 -19L-13 -10M44 -19L13 -10', { stroke: INK, width: 6 })),
  layer('glasses', {
    in: 'body',
    at: life([-6, -20], { hit: [[0, [-6, -20], ease.out], [6, [-4, 14], 'hold'], [32, [-4, 14], ease.in], [38, [-6, -23], ease.out], [46, [-6, -20]]], doze: [[0, [-6, -20], ease.soft], [60, [-6, -14], ease.soft], [120, [-6, -4]]], ...Object.fromEntries(dark.map((part) => [part, [[0, [-6, -4], 'hold']]])), peek: [[0, [-6, -4], ease.out], [6, [-6, 12], 'hold'], [30, [-6, 12], ease.in], [40, [-6, -4]]] }),
    turn: life(0, { hit: [[0, 0, ease.out], [6, -5, 'hold'], [32, -5, ease.in], [38, 0]], doze: [[0, 0, ease.soft], [120, 6]], ...Object.fromEntries(dark.map((part) => [part, [[0, 6, 'hold']]])) }),
  }, draw('M-56 -20H56L54 -6C52 15 44 22 30 22C15 22 8 14 5 -4H-5C-8 14 -15 22 -30 22C-44 22 -52 15 -54 -6Z', { fill: INK }), draw('M-44 -8L-32 10M-34 -9L-26 3M18 -8L30 10M28 -9L36 3', { stroke: '#6b625d', width: 4 })),
  layer('mouth', { in: 'body', at: [-6, 38], size: life([100, 100], { hit: stretch([0, 70, 230, ease.out], [16, 74, 190, ease.out], [30, 100, 100]), breathe: stretch([0, 60, 160], [26, 70, 240], [65, 60, 160]), stir: stretch([0, 60, 160, 'hold']), peek: stretch([0, 60, 160, 'hold']) }) }, draw(circle(14, 0, 0, 3.2), { fill: INK })),
]

const spikes = Array.from({ length: 10 }, (_, i) => (Math.PI * 2 * i) / 10)
const germ: Layer[] = [
  layer('body', hit(moves(middle, 44, 13, 16, 42), { size: stretch([0, 76, 134, ease.out], [10, 126, 124], [24, 92, 96], [50, 100, 100]), turn: [[0, -9, ease.linear], [4, 9, ease.linear], [8, -9, ease.linear], [12, 8, ease.linear], [17, -6, ease.linear], [23, 4, ease.soft], [50, 0]] }), group({ size: 140 },
    draw(spikes.map((a) => `M${Math.cos(a) * 34} ${Math.sin(a) * 34}L${Math.cos(a) * 54} ${Math.sin(a) * 54}`).join(''), { stroke: RED, width: 4 }), draw(spikes.map((a) => circle(8, Math.cos(a) * 58, Math.sin(a) * 58)).join(''), { fill: RED }),
    draw(circle(42), { fill: DARK }), draw(hatch(circle(42), { light: [-14, -12], gap: 8, edge: 4 }), { stroke: RED, width: 3 }))),
  layer('eyes', { in: 'body', at: life([-2, -4], { left: [[0, [-9, -3], 'hold']], right: [[0, [6, -5], 'hold']] }), size: eyes(stretch([0, 140, 146, 'hold'], [24, 140, 146], [46, 100, 100])) }, group({ size: 140 },
    white(-14, 0, 11), white(14, 0, 11), pupil(-12, 2, 5), pupil(16, 2, 5), draw('M-24 -20L-8 -14M24 -20L8 -14', { stroke: INK, width: 5 }))),
  lids([-2, -4], 14, 9, 1.4),
]

const ring = (half: 'back' | 'front'): Drawing[] => {
  const d = half === 'back' ? 'M-60 0C-60 -11 -33 -19 0 -19C33 -19 60 -11 60 0' : 'M-60 0C-60 11 -33 19 0 19C33 19 60 11 60 0'
  const stripes = half === 'back' ? 'M-41 -14L-31 -16M31 -16L41 -14' : 'M-46 12L-33 16M-7 19H7M33 16L46 12'
  return [draw(d, { stroke: BONE, width: 27 }), draw(stripes, { stroke: RED, width: 27, cap: 'butt' })]
}
const big = { size: 140 }
const float = hit(moves(low, 34, 8, 6, 0), { at: [[0, [M, M + 50], ease.out], [18, [M, M + 24], ease.soft], [46, low]], size: stretch([0, 118, 80, ease.out], [12, 94, 108], [24, 106, 95], [36, 98, 103], [50, 100, 100]), turn: [[0, 0, ease.out], ...[-9, 9, -8, 7, -5].map((a, i): Key => [5 + i * 8, a, ease.soft]), [50, 0]] })
const cousin: Layer[] = [
  layer('ring back', float, group({ at: [0, 42], ...big }, ...ring('back'))),
  layer('body', float, group(big, ...body(), shine())),
  layer('ring front', float, group({ at: [0, 42], ...big }, ...ring('front'))),
  layer('eyes', { in: 'body', at: [3, -8], size: eyes([[0, [116, 16], 'hold'], [38, [116, 16], ease.out], [47, [100, 100]]]) }, group(big, white(-17, 0), white(17, 0), pupil(-14, 1), pupil(20, 1))),
  lids([3, -8], 24, 14),
]
const drawn: Record<Who, Layer[]> = { red, white: bouncer, germ, drop: cousin }

// The file: the parts as they are, and after them the notes, each with its picture.
const STAND = sum, LIE = sum + 1, NOTES = sum + 2, COUNT = noteOf(TOUCH + 1, 0, 0), END = NOTES + COUNT * NOTE
/** 0 to 1, for each of the ways to play. */
const LOUDNESS = [1, 0.55, 0.28, 0.16]
export const resident = (who: Who) => {
  const act: Asset = { id: 'act', size: [BOX, BOX], frames: sum, layers: drawn[who] }
  const { sample, gain, notes } = pads[who], time: Key[] = [[0, 0, ease.linear], [sum - 0.01, sum - 0.01, 'hold'], [STAND, at.left + 35, 'hold'], [LIE, at.breathe + 65, 'hold']], played: Voice['notes'] = []
  for (let how = LOUD; how <= TOUCH; how++) for (let chord = 0; chord < 4; chord++) for (let turn = 0; turn < TURNS; turn++) {
    const first = NOTES + noteOf(how, chord, turn) * NOTE, on = first + EARLY, rate = 2 ** (notes[chord]![turn]! / 12)
    const part = how === LOUD ? 'hit' : how === TOUCH ? 'peek' : 'stir'
    time.push([first, how === LOUD ? at.left + 35 : at.breathe + 65, 'hold'], [on, at[part], ease.linear], [on + parts[part] - 0.01, at[part] + parts[part] - 0.01, 'hold'])
    played.push([on, on + 60, rate, gain * LOUDNESS[how]!])
  }
  return scene(who, [BOX, BOX], END, [layer('act', { shows: { asset: act, time } })], {
    // Until it arrives there is nothing of it.
    away: [0, 1], ...Object.fromEntries((Object.keys(parts) as Part[]).map((part) => [part, [at[part], at[part] + parts[part]]])),
    stand: [STAND, STAND + 1], lie: [LIE, LIE + 1], notes: [NOTES, END],
  }, [{ file: sample, from: NOTES, to: END, notes: played }])
}

/**
 * The same mind for all four. `tap` is a finger or a key: it plays the note `next`, at once. `hit` plays `note`, `early`
 * frames later, for who knows in time when it should sound.
 */
const here = flag('here', true)
export const machine = write([
  state('away', 'away', [], { autoplay: false }),
  state('arrive', 'arrive', [go('stand', over)], { entryActions: [set('here', true), set('busy', true), set('night', false)] }),
  state('stand', 'stand', [go('lie', flag('night', true))], { autoplay: false, entryActions: [set('busy', false)] }),
  state('lie', 'lie', [go('stand', flag('night', false))], { autoplay: false, entryActions: [set('busy', false)] }),
  crossing('nod', 'stand', [{ type: 'SetRandom', inputName: 'luck', min: 0, max: 6, integer: true }, { type: 'Toggle', inputName: 'left' }], go('breathe', flag('night', true)), go('blink', number('luck', 'Equal', 0)), go('left', flag('left', true)), go('right', flag('left', false))),
  // They stay on their last frame until there is another beat.
  ...(['left', 'right', 'blink', 'breathe'] as const).map((name) => state(name, name, [])),
  state('doze', 'doze', [go('lie', over)], { entryActions: [set('busy', true), set('night', true)] }),
  crossing('up', 'stand', [set('night', false)], go('stand')),
  state('leave', 'leave', [], { entryActions: [set('here', false)] }),
  crossing('tapped', 'stand', [tell('tapped'), set('note', '$next'), set('early', 0)], go('struck')),
  crossing('struck', 'stand', [set('busy', true), set('frame', '$note'), { type: 'Multiply', inputName: 'frame', value: NOTE }, add('frame', NOTES + EARLY), { type: 'Decrement', inputName: 'frame', value: '$early' }], go('play')),
  state('play', 'notes', [go('stand', waited)], { entryActions: [{ type: 'SetFrame', value: '$frame' }, ...wait(0.8)] }),
], [
  go('tapped', event('tap'), here), go('struck', event('hit'), here), go('nod', event('beat'), flag('busy', false), here),
  go('arrive', event('burst')), go('doze', event('sleep'), here), go('up', event('awake'), here), go('leave', event('leaving'), here),
], { tap: 'event', hit: 'event', beat: 'event', here: false, busy: false, night: false, left: false, luck: 0, next: noteOf(LOUD, 0, 0), note: 0, early: 0, frame: 0 }, [
  { type: 'PointerDown', layerName: 'act', actions: [{ type: 'Fire', inputName: 'tap' }] },
])
/** The same for one that is alone on a page: it is there from the start, and only the page tells it of a beat. */
export const alone = { ...machine, initial: 'stand', inputs: machine.inputs.map((it) => (it.name === 'here' ? { ...it, value: true } : it)) }
