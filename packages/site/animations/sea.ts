/**
 * The bottom of the page as a .riv file: the picture of flood.ts, but it knows where the pointer is. The drop looks there, eyes first, and the
 * shark swims over and goes around it. What can be blended is kept in things of its own, one inside of the other, so that no two layers of
 * the machine ever write the same number.
 */
import { DROP } from './bloddie.ts'
import { DIM, FIN, H, LOOP, RING, SHADE, STRIPES, W, wave } from './flood.ts'
import { follow } from './follow.ts'
import { BONE, DARK, ease, hatch, INK, outlines, type Point, RED } from './lottie.ts'
import { type Act, type Key, type Link, type Props, Riv, type Test, type Thing, type Track, type Type } from './riv.ts'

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

// Where somebody has tapped a ring goes out, on the water also if that was in the sky or below the picture.
const tapped = node(world, { x: MID }), rings = node(world)
add('Moved', rings, { target: tapped, hasLeastY: true, leastY: SKY + 262, hasMostY: true, mostY: SKY + 318 })
const ripple = node(rings, { alpha: 0 })
oval(ripple, [60, 11], { stroke: BONE, width: 3 })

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
const fin = (color: string, lines: string, d = FIN, props: Props<'Node'> = {}) => { const it = node(facing, props); shape(it, SHADE, { stroke: lines, width: 3 }); shape(it, d, { fill: color }); return it }
// Where it comes out of the water one sees that there is a back below its fin.
const near = fin(BONE, DIM, FIN.replace('Z', 'C62 72 84 100 96 150H-104C-92 106 -72 76 -46 60Z'))
const wake = node(near, { x: 40, y: 8, sx: 0 })
shape(wake, 'M4 0H40M10 9H30M22 18H54', { stroke: BONE, width: 3 })

// The swimmer
const swimmer = node(undefined, { x: MID, y: 204 })
const raft = node(swimmer), hands = node(raft, { y: 14, sy: 0 })
for (const x of [-35, 35]) oval(hands, [9, 11], { fill: RED }, [x, 0])
const ring = node(raft, { y: 10 })
shape(ring, STRIPES, { stroke: RED, width: 11, cap: 0 })
shape(ring, RING, { fill: BONE })
// Everything of the drop is around its feet.
const drop = node(swimmer, { y: 12, sx: 0.92, sy: 0.92 }), spin = node(drop, { y: -50 }), squash = node(spin, { y: 50 }), breath = node(squash)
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
const lids = node(face), blink = node(lids), mouth = node(face, { y: 25, sy: 0 })
shape(mouth, 'M-11 0C-8 -5 -6 -5 -3.5 0C-2 4 2 4 3.5 0C6 -5 8 -5 11 0', { stroke: INK, width: 4 })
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
const hole = node(raft, { y: 10 })
oval(hole, [61, 15], { fill: DIM }, [0, -4])
oval(hole, [78, 25], { fill: BONE })

// It sprays there, too. All drops of a spray fly at once, each to its own height, so a single size does it.
const wet = node(world, { y: 226 })
add('Moved', wet, { target: tapped, copyY: false })
const sprays = ([[[-104, -96, 9], [30, -150, 13], [92, -78, 8]], [[-60, -128, 11], [-128, -48, 7], [122, -110, 10]]] as [number, number, number][][]).map((drops) => {
  const spray = node(wet, { sy: 0 })
  for (const [x, y, r] of drops) oval(spray, [r, r * 1.25], { fill: RED }, [x, y])
  return spray
})
shape(back, wave(240, 26, 214), { fill: DARK })
const far = fin('#8d7f77', '#5f524c', FIN, { alpha: 0 })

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
const cruise = ([[orbit, 'x', 0], [orbit, 'sx', 1], [orbit, 'sy', 1], [facing, 'sx', 1], [near, 'alpha', 1], [far, 'alpha', 0], [wake, 'sx', 0]] as Track[])
loop('cruise', LOOP, [hunts, 'strength', 0], ...cruise,
  [hunter, 'x', [[0, MID + 460, linear], [150, MID + 320, soft], [240, MID + 290, soft], [420, MID + 470, linear], [LOOP, MID + 460]]],
  [orbit, 'y', [[0, 300, soft], [60, 204, soft], [170, 208, soft], [232, 310, 'hold'], [LOOP, 300]]], [facing, 'turn', [[0, -10, soft], [120, 4, soft], [232, -16]]])
once('notice', 34, ...cruise, [orbit, 'y', [[0, 230, out], [16, 186, soft], [34, 200]]], [facing, 'turn', [[0, 0, out], [8, 12, soft], [16, -8, soft], [24, 5, soft], [34, 0]]])
const around = (way: number, end: number): Track => [facing, 'sx', [[0, way, 'hold'], [end - 22, way, ease.in], [end, 0]]]
// It always swims a little too far, and turns.
const waves = (end: number): Track => [orbit, 'y', [0, 1, 2, 3, 4].map((i): Key => [Math.round((i * end) / 4), i === 4 ? 194 : i % 2 ? 214 : 202, soft])]
const rush = (name: string, way: 1 | -1) => once(name, 104, [hunts, 'strength', [[0, 0, [0.6, 0, 0.35, 1]], [100, 1]]], [orbit, 'x', [[0, 0, both], [104, way * -R]]], waves(104), around(way, 104), [facing, 'turn', [[0, 0, out], [18, way * -16, soft], [80, way * -10, soft], [104, way * 8]]], [wake, 'sx', [[0, 0, both], [20, 1.5, both], [104, 0.4]]])
rush('rush left', 1)
rush('rush right', -1)
// The pointer has run away: after it, and not backward.
const sprint = (name: string, way: 1 | -1) => once(name, 84, [hunts, 'strength', 1], [orbit, 'x', [[0, 0, both], [84, way * -R]]], waves(84), [orbit, 'sx', 1], [orbit, 'sy', 1], around(way, 84), [facing, 'turn', [[0, way * -20, soft], [56, way * -14, soft], [84, way * 8]]], [near, 'alpha', 1], [far, 'alpha', 0], [wake, 'sx', [[0, 1.5, both], [84, 0.4]]])
sprint('sprint left', 1)
sprint('sprint right', -1)
// One half of the way around it is in front and large, the other one behind and small. Where it turns, one sees it from the front: a line.
const pass = (name: string, way: 1 | -1, y: number, size: number) => once(name, LAP,
  [hunts, 'strength', 1], [orbit, 'x', [[0, way * R, soft], [LAP, -way * R]]],
  [orbit, 'y', [[0, 194, out], [LAP / 2, y, [0.7, 0, 0.84, 0.2]], [LAP, 194]]],
  ...(['sx', 'sy'].map((s): Track => [orbit, s, [[0, 0.95, soft], [LAP / 2, size, soft], [LAP, 0.95]]])),
  [facing, 'sx', [[0, 0, out], [30, way, 'hold'], [LAP - 26, way, ease.in], [LAP, 0]]], [facing, 'turn', [[0, way * 12, out], [40, way * -6, soft], [LAP - 40, way * -4, soft], [LAP, way * -14]]],
  [near, 'alpha', way > 0 ? 1 : 0], [far, 'alpha', way > 0 ? 0 : 1], [wake, 'sx', [[0, 0, both], [40, 0.9, both], [LAP - 40, 0.9, both], [LAP, 0]]])
pass('before', 1, 216, 1.16)
pass('behind', -1, 184, 0.8)
once('dive', 40, [orbit, 'y', [[0, 200, [0.5, -0.4, 0.8, 0.5]], [36, 325]]], [facing, 'turn', [[0, 0, soft], [36, -30]]])
once('rise', 120, [hunts, 'strength', 1], [orbit, 'x', [[0, 0, 'hold'], [40, 0, [0.5, 0, 0.6, 1]], [120, -R]]], [orbit, 'y', [[0, 330, 'hold'], [8, 330, rise], [22, 150, soft], [42, 222, soft], [60, 206, soft], [120, 194]]], [orbit, 'sx', [[0, 1.16, soft], [120, 0.95]]], [orbit, 'sy', [[0, 1.16, soft], [120, 0.95]]],
  [facing, 'sx', [[0, 1, 'hold'], [94, 1, ease.in], [120, 0]]], [facing, 'turn', [[0, 24, 'hold'], [8, 24, soft], [26, -14, soft], [46, 6, soft], [64, 0]]], [near, 'alpha', 1], [far, 'alpha', 0], [wake, 'sx', [[0, 0, 'hold'], [44, 0, both], [70, 1, both], [120, 0]]])
const bored = { to: 'bored', when: [['guest', '=', false]] as Test[], ms: 200, early: true }, dives = { to: 'under', when: [['splash'], ['over', '=', false]] as Test[], ms: 80 }
const flees = ['left', 'right'].map((way) => ({ to: `sprints ${way}`, when: [[`off ${way}`]] as Test[], ms: 180, ease: out }))
// While it is still on its way it takes longer to turn, as it has some way to make up.
const turning = { after: 700, ms: 500, ease: both }
const prowls: Act[] = [{ set: 'hunting', to: true }]
sea.layer('shark', [
  { name: 'cruises', animation: 'cruise', acts: [{ set: 'hunting', to: false }], links: [{ to: 'notices', when: [['guest']], ms: 160, ease: out }] },
  { name: 'notices', animation: 'notice', links: [{ to: 'rushes right', after: 'end', when: [['right']] }, { to: 'rushes left', after: 'end' }] },
  { name: 'rushes left', animation: 'rush left', acts: prowls, links: [{ ...flees[1]!, ...turning }, { to: 'behind', after: 'end' }] },
  { name: 'rushes right', animation: 'rush right', acts: prowls, links: [{ ...flees[0]!, ...turning }, { to: 'before', after: 'end' }] },
  { name: 'before', animation: 'before', links: [bored, dives, ...flees, { to: 'behind', after: 'end' }] },
  { name: 'behind', animation: 'behind', links: [bored, dives, ...flees, { to: 'before', after: 'end' }] },
  { name: 'sprints left', animation: 'sprint left', links: [dives, flees[1]!, { to: 'behind', after: 'end' }] },
  { name: 'sprints right', animation: 'sprint right', links: [dives, flees[0]!, { to: 'before', after: 'end' }] },
  { name: 'bored', animation: 'dive', acts: [{ set: 'hunting', to: false }], links: [{ to: 'cruises', after: 'end' }] },
  { name: 'under', animation: 'dive', links: [{ to: 'rises', after: 'end' }] },
  { name: 'rises', animation: 'rise', links: [...flees, { to: 'behind', after: 'end' }] },
])

// How it feels
const at = (x: number, y: number): Track[] => [[squash, 'sx', x], [squash, 'sy', y]]
const easy: Track[] = [[squash, 'x', 0], [spin, 'turn', 0], [fears, 'strength', 0], [mouth, 'sy', 0], [hands, 'sy', 0], [raft, 'y', 0]]
once('calm', 60, ...at(1, 1), ...easy, [lids, 'sx', 1], [lids, 'sy', 1])
// It makes itself small, holds on, and shivers.
loop('worried', 8, ...at(1.07, 0.84), [squash, 'x', [[0, -0.9, soft], [4, 0.9, soft], [8, -0.9]]], [spin, 'turn', 0], [lids, 'sx', 1.1], [lids, 'sy', 1.18], [fears, 'strength', 0.1], [mouth, 'sy', 1], [hands, 'sy', 1], [raft, 'y', -3])
once('relieved', 80, ...easy,
  [squash, 'sx', [[0, 1.02, soft], [22, 0.94, soft], [46, 1.09, soft], [66, 0.98, soft], [80, 1]]], [squash, 'sy', [[0, 0.94, soft], [22, 1.09, soft], [46, 0.9, soft], [66, 1.02, soft], [80, 1]]],
  [lids, 'sx', 1], [lids, 'sy', [[0, 1.1, both], [18, 0.1, 'hold'], [52, 0.1, out], [64, 1]]])
once('hop', 100,
  [drop, 'y', [[0, 12, 'hold'], [10, 12, rise], [32, -112, fall], [54, 12]]], [spin, 'turn', [[0, 0, 'hold'], [12, 0, [0.4, 0, 0.6, 1]], [50, 360, 'hold'], [51, 0]]],
  [squash, 'sx', [[0, 1, out], [7, 1.26, soft], [15, 0.8, soft], [32, 1.04, soft], [51, 0.86, linear], [57, 1.36, out], [68, 0.86, soft], [80, 1.07, soft], [100, 1]]],
  [squash, 'sy', [[0, 1, out], [7, 0.68, soft], [15, 1.26, soft], [32, 0.96, soft], [51, 1.18, linear], [57, 0.58, out], [68, 1.18, soft], [80, 0.94, soft], [100, 1]]],
  [raft, 'y', [[0, 0, out], [8, 7, soft], [20, -5, soft], [34, 2, soft], [53, 0, out], [60, 17, soft], [74, -6, soft], [88, 2, soft], [100, 0]]],
  [squash, 'x', 0], [fears, 'strength', 0], [mouth, 'sy', 0], [hands, 'sy', 0], [lids, 'sx', 1], [lids, 'sy', [[0, 1, out], [6, 0.6, soft], [14, 1.2, 'hold'], [52, 1.2, out], [56, 0.1, 'hold'], [68, 0.1, out], [76, 1]]])
const hops = { to: 'hops', when: [['tap']] as Test[], ms: 60 }, worry = [['close'], ['hunting']] as Test[]
sea.layer('mood', [
  { name: 'calm', animation: 'calm', links: [hops, { to: 'worried', when: worry, ms: 280, ease: ease.over, early: true }] },
  { name: 'worried', animation: 'worried', links: [hops, ...worry.flatMap(([name]): Link[] => [{ to: 'relieved', after: 1500, when: [[name, '=', false]], ms: 160 }, { to: 'calm', when: [[name, '=', false]], ms: 400, ease: ease.over, early: true }])] },
  { name: 'relieved', animation: 'relieved', links: [hops, { to: 'calm', after: 'end' }] },
  { name: 'hops', animation: 'hop', links: [{ to: 'calm', after: 'end' }] },
])
const fly = (spray: Thing, late: number, long: number): Track[] => [[spray, 'sx', [[late, 0.25, [0.2, 0.5, 0.6, 1]], [late + long, 1]]], [spray, 'sy', [[0, 0, 'hold'], [late + 1, 0, rise], [late + long / 2, 1, fall], [late + long, 0]]]]
const ringed = (late: number): Track[] => [[ripple, 'sx', [[late, 0.1, out], [late + 50, 1.3]]], [ripple, 'sy', [[late, 0.1, out], [late + 50, 1.3]]], [ripple, 'alpha', [[0, late ? 0 : 1, 'hold'], [late + 20, 1, linear], [late + 50, 0]]]]
once('spray', 50, ...fly(sprays[0]!, 0, 50), ...fly(sprays[1]!, 6, 40), ...ringed(0))
once('land', 100, ...fly(sprays[0]!, 50, 50), ...fly(sprays[1]!, 56, 40), ...ringed(50))
const sprayed: Link[] = [{ to: 'lands', when: [['tap']] }, { to: 'sprays', when: [['splash'], ['over', '=', false]] }]
sea.layer('water', [
  { name: 'flat', animation: 'nothing', links: sprayed },
  // The shark comes up there a moment later.
  { name: 'sprays', animation: 'spray', links: [{ to: 'again', after: 'end', when: [['hunting']] }, { to: 'flat', after: 'end' }] },
  { name: 'again', animation: 'spray', links: [{ to: 'flat', after: 'end' }] },
  { name: 'lands', animation: 'land', links: [{ to: 'flat', after: 'end' }] },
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
sea.listen(all, ['click'], { align: tapped }, { fire: 'splash' })
for (const [way, side] of [['left', -1], ['right', 1]] as const) {
  sea.input(`off ${way}`, 'trigger')
  sea.listen(zone(side * 2230, 0, 4000, 4 * H, felt), ['move', 'enter', 'down'], { fire: `off ${way}` })
}
