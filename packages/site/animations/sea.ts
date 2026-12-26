/**
 * The bottom of the page as a .riv file: the picture of flood.ts, but it knows where the pointer is. The drop looks there, eyes first, and the
 * shark swims over and goes around it. What can be blended is kept in things of its own, one inside of the other, so that no two layers of
 * the machine ever write the same number.
 */
import { DROP } from './bloddie.ts'
import { DIM, FIN, H, LOOP, RING, SHADE, STRIPES, W, wave } from './flood.ts'
import { follow } from './follow.ts'
import { BONE, DARK, ease, hatch, INK, outlines, type Point, RED } from './lottie.ts'
import { type Key, type Props, Riv, type Test, type Thing, type Track, type Type } from './riv.ts'

/** More sky than the picture for lottie-web has, for jumps. */
export const SKY = 110
export const sea = new Riv('sea', [W, H + SKY])
const MID = W / 2, { linear, soft, out, both, fall, rise } = ease
const world = sea.add('Node', undefined, { y: SKY })
const add = <T extends Type>(type: T, up: Thing = world, props: Props<T> = {}) => sea.add(type, up, props)
const node = (up?: Thing, props: Props<'Node'> = {}) => add('Node', up, props)
const shape = (up: Thing | undefined, d: string, paint: Parameters<Riv['paint']>[1], ...skin: Parameters<Riv['path']>[2][]) => {
  const it = add('Shape', up)
  sea.path(it, d, skin[0])
  sea.paint(it, paint)
  return it
}
const oval = (up: Thing, [rx, ry]: Point, paint: Parameters<Riv['paint']>[1], [x, y]: Point = [0, 0]) => {
  const it = add('Shape', up, { x, y })
  add('Ellipse', it, { width: rx * 2, height: ry * 2 })
  sea.paint(it, paint)
  return it
}
/** Where one can point at. It is never seen. */
const zone = (x: number, y: number, width: number, height: number, up?: Thing) => { const it = add('Shape', up, { x, y }); add('Box', it, { width, height }); return it }
const everywhere = () => zone(MID, 0, W, 2 * H)

// The pointer, as it is now and as it is felt.
const aim = node(undefined, { x: MID, y: 100 })
const felt = follow(sea, 'near', 22, world, everywhere, [MID, 200])

// Water. All of it is there twice as wide as a wave more than one sees, so it can go on by one wave and begin again.
const front = node(), back = node()
for (const k of [0, 1, 2]) {
  const line = add('Shape', front)
  sea.path(line, `M${360 * (-0.64 - k * 0.07)} ${290 + k * 15}H${W + 360}`)
  const dashes = add('Dashes', sea.paint(line, { stroke: DARK })), long = 360 * (0.34 - k * 0.05)
  add('Dash', dashes, { long }); add('Dash', dashes, { long: 360 - long })
}
shape(front, wave(360, 34, 256), { fill: RED })

// The shark. It is there twice, as it swims before and behind of everything.
const hunter = node(undefined, { x: MID + 460 }), hunts = add('Moved', hunter, { target: felt, copyY: false, strength: 0 })
const orbit = node(hunter, { y: 310 }), facing = node(orbit)
const fin = (color: string, lines: string, props: Props<'Node'> = {}) => { const it = node(facing, props); shape(it, SHADE, { stroke: lines, width: 3 }); shape(it, FIN, { fill: color }); return it }
const near = fin(BONE, DIM)

// The swimmer
const swimmer = node(undefined, { x: MID, y: 204 })
const ring = node(swimmer, { y: 10 })
shape(ring, STRIPES, { stroke: RED, width: 11, cap: 0 })
shape(ring, RING, { fill: BONE })
// Everything of the drop is around its feet.
const drop = node(swimmer, { y: 12, sx: 0.92, sy: 0.92 }), squash = node(drop), breath = node(squash)
const bones: Thing[] = []
for (const y of [0, -50, -50]) bones.push(add('Bone', bones.at(-1) ?? breath, { y }))

// What it looks with: a place in its head that the pointer pulls at, but never far.
const socket = node(undefined, { x: MID, y: 166 })
const gaze = node(socket), looks = add('Moved', gaze, { target: aim, strength: 0 }), fears = add('Moved', gaze, { target: facing, strength: 0 })
add('Near', gaze, { target: socket, far: 5.6 })
const turned = node(socket), turns = add('Moved', turned, { target: felt, strength: 0 })
add('Near', turned, { target: socket, far: 9 })
const face = node(bones[0], { x: 2, y: -54 })
add('Moved', face, { target: turned, from: 1, to: 1, onTop: true })
const lids = node(face), blink = node(lids)
for (const x of [-15, 19]) {
  const pupil = node(blink, { x, y: 3 })
  add('Moved', pupil, { target: gaze, from: 1, to: 1, onTop: true })
  oval(pupil, [5.5, 5.5 * 1.15], { fill: INK })
}
for (const x of [-15, 19]) oval(blink, [11, 11 * 1.25], { fill: BONE }, [x, 2])

// Its body leans to where the pointer is felt: a needle points there, and each bone turns by a part of that.
const lure = node(undefined, { x: MID, y: -90 }), pulls = add('Moved', lure, { target: felt, copyY: false, strength: 0 })
const needle = add('Bone', node(undefined, { x: MID, y: 200, turn: -90 }), { long: 10 })
add('Points', needle, { target: lure })
bones.forEach((bone, i) => add('Turned', bone, { target: needle, from: 1, to: 1, onTop: true, byX: [0.06, 0.11, 0.2][i]! }))

const step = (from: number, to: number, x: number) => { const t = Math.max(0, Math.min(1, (x - from) / (to - from))); return t * t * (3 - 2 * t) }
/** How much of a point goes with which bone, in the way the format has it: a byte for each. */
const shares = ([, y]: Point) => {
  const up = step(-45, -90, y), top = step(-85, -140, y)
  const all = [1 - up, up * (1 - top), up * top].map((x) => Math.round(x * 255))
  all[0]! += 255 - all[0]! - all[1]! - all[2]!
  let much = 0, which = 0, at = 0
  all.forEach((x, i) => { if (x) { much += x * 256 ** at; which += (i + 1) * 256 ** at; at++ } })
  return { much, which }
}
const skinned = new Set<Thing>()
const skin = (path: Thing, vertex: Thing, points: Point[]) => {
  if (!skinned.has(path)) {
    skinned.add(path)
    const skin = add('Skin', path)
    bones.forEach((bone, i) => add('Tendon', skin, { bone, bindY: -50 * i }))
  }
  const [own, back, ahead] = points.map(shares)
  if (!back || !ahead) add('Weight', vertex, own!)
  else add('CurveWeight', vertex, { ...own, backMuch: back.much, backWhich: back.which, aheadMuch: ahead.much, aheadWhich: ahead.which })
}
const standing = (d: string) => outlines(d).map(({ c, v, i, o }) => v.reduce((d, p, k) => {
  const q = v[k + 1] ?? (c ? v[0]! : undefined), to = (k + 1) % v.length, at = ([x, y]: Point, [a, b]: Point) => `${x + a} ${y + b - 50}`
  return `${d}${k ? '' : `M${at(p, [0, 0])}`}${q ? (Math.hypot(...o[k]!, ...i[to]!) < 0.01 ? `L${at(q, [0, 0])}` : `C${at(p, o[k]!)} ${at(q, i[to]!)} ${at(q, [0, 0])}`) : ''}`
}, '') + (c ? 'Z' : '')).join('')
/** Its two long sides get a point in the middle, so that they can bend. */
const supple = 'M7 -101C10 -88.5 20.75 -74 30.5 -57.6C41 -40 50 -21.5 50 0C50 27.6 27.6 50 0 50C-27.6 50 -50 27.6 -50 0C-50 -19 -39.75 -34.5 -28.4 -50.1C-17 -66 -1 -81.5 7 -101Z'
shape(breath, standing(hatch(DROP, { light: [-17, -13] })), { stroke: DARK, width: 3 }, skin)
shape(breath, standing(supple), { fill: RED }, skin)
const hole = node(swimmer, { y: 10 })
oval(hole, [61, 15], { fill: DIM }, [0, -4])
oval(hole, [78, 25], { fill: BONE })

shape(back, wave(240, 26, 214), { fill: DARK })
const far = fin('#8d7f77', '#5f524c', { alpha: 0 })

// How all of it moves

const loop = (name: string, frames: number, ...tracks: Track[]) => sea.animation(name, frames, tracks, true)
const once = (name: string, frames: number, ...tracks: Track[]) => sea.animation(name, frames, tracks)
const alone = (name: string) => sea.layer(name, [{ name, animation: name, links: [] }])

loop('waves', LOOP, [front, 'x', [[0, 0, linear], [LOOP, -360]]], [back, 'x', [[0, 0, linear], [LOOP, 240]]])
loop('bob', LOOP, [swimmer, 'y', [0, 1, 2, 3, 4].map((i): Key => [i * 120, i % 2 ? 184 : 204, soft])], [swimmer, 'turn', [[0, -5, soft], [60, 4, soft], [180, -4, soft], [300, 5, soft], [420, -4, soft], [LOOP, -5]]])
loop('breath', 120, [breath, 'sx', [[0, 1, soft], [60, 1.022, soft], [120, 1]]], [breath, 'sy', [[0, 1, soft], [60, 0.978, soft], [120, 1]]])
const shut = (at: number): Key[] => [[at, 1, ease.in], [at + 4, 0.08, out], [at + 11, 1, 'hold']]
loop('blink', 460, [blink, 'sy', [[0, 1, 'hold'], ...shut(90), ...shut(290), ...shut(304)]])
for (const it of ['waves', 'bob', 'breath', 'blink']) alone(it)

sea.input('here', false)
// A quick tap can be over before the machine looks again.
sea.input('came', 'trigger')
sea.input('guest', false)
sea.input('hunting', false)
sea.input('close', false)
sea.input('over', false)
sea.input('tap', 'trigger')
sea.input('splash', 'trigger')

// Whoever was here is not forgotten at once.
once('nothing', 60)
sea.layer('guest', [
  { name: 'nobody', animation: 'nothing', acts: [{ set: 'guest', to: false }], links: [{ to: 'somebody', when: [['came']] }] },
  { name: 'somebody', animation: 'nothing', acts: [{ set: 'guest', to: true }], links: [{ to: 'gone', when: [['here', '=', false]] }] },
  { name: 'gone', animation: 'wait', links: [{ to: 'somebody', when: [['came']] }, { to: 'nobody', after: 'end' }] },
])
once('wait', 240)

// Its eyes: with nobody there, it looks around as it always did.
const none = [[looks, 0], [turns, 0], [pulls, 0]] as const
loop('look around', LOOP, ...none.map(([it, x]): Track => [it, 'strength', x]), [gaze, 'x', [[0, 0, 'hold'], [40, 0, out], [48, 5, 'hold'], [240, 5, out], [250, 0, 'hold'], [330, 0, out], [338, -5, 'hold'], [440, -5, out], [448, 0]]], [gaze, 'y', [[0, 0, 'hold'], [40, 0, out], [48, 1, 'hold'], [240, 1, out], [250, 2, 'hold'], [330, 2, out], [338, 0]]],
  [lure, 'x', [[0, MID, 'hold'], [44, MID, both], [84, MID + 150, 'hold'], [246, MID + 150, both], [290, MID, 'hold'], [334, MID, both], [374, MID - 150, 'hold'], [440, MID - 150, both], [LOOP, MID]]])
once('look', 60, [looks, 'strength', 0.06], [turns, 'strength', 0.035], [pulls, 'strength', 1], [gaze, 'x', 0], [gaze, 'y', 0])
sea.layer('eyes', [
  { name: 'alone', animation: 'look around', links: [{ to: 'looks', when: [['guest']], ms: 220, ease: out, early: true }] },
  { name: 'looks', animation: 'look', links: [{ to: 'alone', when: [['guest', '=', false]], ms: 600, ease: both, early: true }] },
])

// The shark
const R = 125, LAP = 150
const cruise = ([[orbit, 'x', 0], [orbit, 'sx', 1], [orbit, 'sy', 1], [facing, 'sx', 1], [near, 'alpha', 1], [far, 'alpha', 0]] as Track[])
loop('cruise', LOOP, [hunts, 'strength', 0], ...cruise,
  [hunter, 'x', [[0, MID + 460, linear], [150, MID + 320, soft], [240, MID + 290, soft], [420, MID + 470, linear], [LOOP, MID + 460]]],
  [orbit, 'y', [[0, 300, soft], [60, 204, soft], [170, 208, soft], [232, 310, 'hold'], [LOOP, 300]]], [facing, 'turn', [[0, -10, soft], [120, 4, soft], [232, -16]]])
once('notice', 34, ...cruise, [orbit, 'y', [[0, 230, out], [16, 186, soft], [34, 200]]], [facing, 'turn', [[0, 0, out], [8, 12, soft], [16, -8, soft], [24, 5, soft], [34, 0]]])
const rush = (name: string, way: number, end: number) => once(name, 96, [hunts, 'strength', [[0, 0, [0.6, 0, 0.35, 1]], [90, 1]]], [orbit, 'x', [[0, 0, both], [90, end]]], [orbit, 'y', [[0, 200, soft], [24, 212, soft], [48, 198, soft], [72, 212, soft], [96, 196]]], [facing, 'sx', [[0, 1, both], [12, way]]], [facing, 'turn', [[0, 0, out], [18, -16, soft], [70, -10, soft], [96, 0]]], [orbit, 'sx', 1], [orbit, 'sy', 1])
rush('rush left', 1, R)
rush('rush right', -1, -R)
// One half of the way around it is in front and large, the other one behind and small. Where it turns, one sees it from the front: a line.
const pass = (name: string, way: 1 | -1, y: number, size: number) => once(name, LAP,
  [hunts, 'strength', 1], [orbit, 'x', [[0, way * R, soft], [LAP, -way * R]]],
  [orbit, 'y', [[0, 194, out], [LAP / 2, y, [0.7, 0, 0.84, 0.2]], [LAP, 194]]],
  ...(['sx', 'sy'].map((s): Track => [orbit, s, [[0, 0.95, soft], [LAP / 2, size, soft], [LAP, 0.95]]])),
  [facing, 'sx', [[0, 0, out], [30, way, 'hold'], [LAP - 26, way, ease.in], [LAP, 0]]], [facing, 'turn', [[0, way * 12, out], [40, way * -6, soft], [LAP - 40, way * -4, soft], [LAP, way * -14]]],
  [near, 'alpha', way > 0 ? 1 : 0], [far, 'alpha', way > 0 ? 0 : 1])
pass('before', 1, 216, 1.16)
pass('behind', -1, 184, 0.8)
once('dive', 40, [orbit, 'y', [[0, 200, [0.5, -0.4, 0.8, 0.5]], [36, 325]]], [facing, 'turn', [[0, 0, soft], [36, -30]]])
once('rise', 40, [hunts, 'strength', 1], [orbit, 'x', R], [orbit, 'y', [[0, 325, [0.2, 0.6, 0.4, 1.4]], [30, 194]]], [facing, 'sx', 1], [facing, 'turn', [[0, 20, out], [40, 0]]], [near, 'alpha', 1], [far, 'alpha', 0])
const bored = { to: 'bored', when: [['guest', '=', false]] as Test[], ms: 200, early: true }, wet = { to: 'under', when: [['splash'], ['over', '=', false]] as Test[], ms: 80 }
sea.layer('shark', [
  { name: 'cruises', animation: 'cruise', acts: [{ set: 'hunting', to: false }], links: [{ to: 'notices', when: [['guest']], ms: 160, ease: out }] },
  { name: 'notices', animation: 'notice', links: [{ to: 'rushes right', after: 'end', when: [['right']] }, { to: 'rushes left', after: 'end' }] },
  { name: 'rushes left', animation: 'rush left', links: [{ to: 'before', after: 'end' }] },
  { name: 'rushes right', animation: 'rush right', links: [{ to: 'behind', after: 'end' }] },
  { name: 'before', animation: 'before', acts: [{ set: 'hunting', to: true }], links: [bored, wet, { to: 'behind', after: 'end' }] },
  { name: 'behind', animation: 'behind', links: [bored, wet, { to: 'before', after: 'end' }] },
  { name: 'bored', animation: 'dive', acts: [{ set: 'hunting', to: false }], links: [{ to: 'cruises', after: 'end' }] },
  { name: 'under', animation: 'dive', links: [{ to: 'rises', after: 'end' }] },
  { name: 'rises', animation: 'rise', links: [{ to: 'before', after: 'end' }] },
])

// How it feels
once('calm', 60, [squash, 'sx', 1], [squash, 'sy', 1], [squash, 'y', 0], [lids, 'sx', 1], [lids, 'sy', 1], [fears, 'strength', 0])
loop('worried', 48, [squash, 'sx', [[0, 1.05, soft], [24, 1.03, soft], [48, 1.05]]], [squash, 'sy', [[0, 0.86, soft], [24, 0.88, soft], [48, 0.86]]], [squash, 'y', 6], [lids, 'sx', 1.08], [lids, 'sy', 1.16], [fears, 'strength', 0.1])
once('hop', 90,
  [drop, 'y', [[0, 12, 'hold'], [10, 12, rise], [30, -80, fall], [50, 12]]],
  [squash, 'sx', [[0, 1, out], [7, 1.24, soft], [15, 0.8, soft], [30, 1.02, soft], [47, 0.86, linear], [53, 1.34, out], [63, 0.86, soft], [74, 1.07, soft], [90, 1]]],
  [squash, 'sy', [[0, 1, out], [7, 0.7, soft], [15, 1.26, soft], [30, 0.98, soft], [47, 1.18, linear], [53, 0.6, out], [63, 1.18, soft], [74, 0.94, soft], [90, 1]]],
  [squash, 'y', 0], [lids, 'sx', 1], [lids, 'sy', [[0, 1, out], [6, 0.6, soft], [14, 1.2, 'hold'], [48, 1.2, out], [52, 0.1, 'hold'], [62, 0.1, out], [70, 1]]], [fears, 'strength', 0])
const worry = [['close'], ['hunting']] as Test[]
sea.layer('mood', [
  { name: 'calm', animation: 'calm', links: [{ to: 'hops', when: [['tap']], ms: 60 }, { to: 'worried', when: worry, ms: 260, ease: ease.over, early: true }] },
  { name: 'worried', animation: 'worried', links: [{ to: 'hops', when: [['tap']], ms: 60 }, { to: 'calm', when: [['close', '=', false]], ms: 500, ease: ease.over, early: true }, { to: 'calm', when: [['hunting', '=', false]], ms: 500, ease: ease.over, early: true }] },
  { name: 'hops', animation: 'hop', links: [{ to: 'calm', after: 'end', ms: 100 }] },
])
sea.input('right', false)

// What it hears
const all = everywhere()
sea.listen(all, ['enter', 'move', 'down'], { align: aim }, { set: 'here', to: true }, { fire: 'came' })
sea.listen(all, ['exit'], { set: 'here', to: false })
sea.listen(zone(MID, 0, 560, 2 * H), ['enter', 'move', 'down'], { set: 'close', to: true })
for (const side of [-1, 1]) sea.listen(zone(MID + side * (280 + 1000), 0, 2000, 2 * H), ['enter', 'move', 'down'], { set: 'close', to: false })
sea.listen(zone(MID + 450 + 1000, 0, 2000, 2 * H), ['enter'], { set: 'right', to: true })
sea.listen(zone(MID + 450 - 1500, 0, 3000, 2 * H), ['enter'], { set: 'right', to: false })
const body = zone(0, -60, 130, 150, drop)
sea.listen(body, ['enter', 'down'], { set: 'over', to: true })
sea.listen(body, ['exit'], { set: 'over', to: false })
sea.listen(body, ['click'], { fire: 'tap' })
sea.listen(all, ['click'], { fire: 'splash' })
