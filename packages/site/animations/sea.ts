/**
 * The bottom of the page, where all of it ends up, as a .riv file that knows where the pointer is. The drop looks there, eyes first, and the
 * shark swims over and goes around it. What can be blended is kept in things of its own, one inside of the other, so that no two layers of
 * the machine ever write the same number.
 */
import { DROP } from './bloddie.ts'
import { follow } from './follow.ts'
import { BONE, DARK, ease, hatch, INK, outlines, type Point, RED } from './lottie.ts'
import { type Act, type Key, type Link, type Props, Riv, type State, type Test, type Thing, type Track, type Type } from './riv.ts'

/** As wide as large windows are, or it would have to grow and lose the swimmer's head. The height is that of what always happens. */
const [W, H] = [3840, 340], LOOP = 480
/** Wide enough to move by one wave and be the same again. */
const wave = (long: number, high: number, y: number) => {
  const n = Math.ceil(W / long) + 2
  let d = `M${-long} ${y}`
  for (let i = -1; i < n - 1; i++) d += `C${i * long + long * 0.32} ${y} ${i * long + long * 0.3} ${y - high} ${i * long + long * 0.55} ${y - high}C${i * long + long * 0.78} ${y - high} ${i * long + long * 0.74} ${y} ${(i + 1) * long} ${y}`
  return `${d}V${H + 30}H${-long}Z`
}
/** The half of the ring in front, from the outer edge around to the inner one, and its stripes. */
const RING = 'M-78 0C-78 13.8 -43 25 0 25C43 25 78 13.8 78 0L61 -4C61 4.3 33.7 11 0 11C-33.7 11 -61 4.3 -61 -4Z', STRIPES = 'M-50 3L-57 17M-20 8L-22.5 25M20 8L22.5 25M50 3L57 17'
const FIN = 'M-46 60C-40 10 -20 -30 26 -52C14 -20 18 20 40 60Z', SHADE = 'M-14 22L6 -10M-6 34L14 2M4 44L18 22', DIM = '#c9b6aa'

/** More sky, for jumps up to the text there. */
export const SKY = 310
/** More water, for the text on it: what one points at there is still in the picture. On phones that needs all of this. */
export const DEEP = 310
export const sea = new Riv('sea', [W, H + SKY + DEEP])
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
const TALL = 4 * H, everywhere = () => zone(MID, 0, W, TALL)

// The pointer, as it is now and as it is felt.
const aim = node(undefined, { x: MID, y: 100 })
const felt = follow(sea, 'near', 22, world, everywhere, [MID, 200])

// The shark, when it comes out of the water to bite. It points up, and closes its mouth around `reach`: where the pointer was when it came up.
const mark = node(world, { x: MID, y: 100 })
/** As high as its mouth gets. Above that it would be a tower, and its head would be cut off. */
const REACH = 45
const reach = node(world)
add('Moved', reach, { target: mark, hasLeastY: true, leastY: SKY + REACH })
/** A finger does not point at letters, but the page does. For those it jumps out of the water with all it has. */
const LETTERS = -170
const jumps = add('Moved', reach, { target: mark, strength: 0, hasLeastY: true, leastY: SKY + LETTERS })
/** Where it comes through the water: below the pointer, but always on the water in front. */
const surface = node(world)
add('Moved', surface, { target: node(reach, { y: 105 }), hasLeastY: true, leastY: SKY + 300 })

/** What it can eat: its mouth is open this far to each side, and its uppermost tooth is so high above the middle. One place there, and four around it. */
const MOUTH = 40, TOOTH = 28
const inMouth = zone(0, 0, MOUTH * 2, MOUTH * 2, reach)
const beside = ([[-MOUTH - 2000, 0, 4000], [MOUTH + 2000, 0, 4000], [0, -MOUTH - 1000, MOUTH * 2], [0, MOUTH + 1000, MOUTH * 2]] as const).map(([x, y, width]) => zone(x, y, width, 2000, reach))
/** Aims. What was added last hears of the pointer last, whatever the order of the listeners is. So this has the last word about whether it is in the mouth. */
const hearing = everywhere()

/** What the drop looks at while the shark is there: that, and then the pointer that flies back. The page draws that one, as it goes further than this picture. */
const flyer = node(world)

const bubbles = node(surface)
const bubble = [[-16, 5], [13, 8], [-2, 4]].map(([x, r]) => { const it = node(bubbles, { x, sx: 0, sy: 0 }); oval(it, [r!, r!], { stroke: BONE, width: 3 }); return it })
const above = node(surface)
add('Box', add('Shape', above, { y: -500 }), { width: 1400, height: 1000 })
add('Ellipse', add('Shape', above), { width: 300, height: 34 })
const eater = node(world)
add('Clip', eater, { source: above })
/** From between its teeth to the middle of it. It turns around the teeth, so they are at the pointer whichever way it looks. */
const BITE = { x: 11, y: 50 }
const leaper = node(eater), low = node(surface, { y: 150 - BITE.y })
// While it chews one has to see it, also if it has bitten something at the very bottom. `BOTTOM` is what the page has as well.
const BOTTOM = 434
const [, shows, leaps] = [add('Moved', leaper, { target: low }), add('Moved', leaper, { target: low, strength: 0, hasMostY: true, mostY: SKY + BOTTOM + 150 - BITE.y }), add('Moved', leaper, { target: reach, strength: 0 })]
const dip = node(leaper), flip = node(dip), tilt = node(flip, BITE), bulk = node(tilt)
const hide = (up: Thing, d: string) => { const it = add('Shape', up); sea.path(it, d); return add('Color', add('Fill', it), { color: BONE }) }
const HINGE = { x: 6, y: 44 }
const jaw = () => { const it = node(bulk, HINGE); return [it, node(it, { x: -HINGE.x, y: -HINGE.y })] as const }
// What is on top comes first: the upper jaw with its eyes, then the lower one, then what is in the mouth.
const [upper, up] = jaw(), [lower, chin] = jaw()
const sparks = node(bulk, { alpha: 0 })
shape(sparks, 'M-66 -52L-82 -62L-80 -46L-98 -56M44 -96L40 -114L56 -110L52 -130M88 -40L104 -50L104 -34L122 -44', { stroke: BONE, width: 4 })
const air = node(bulk, { y: -76, alpha: 0 })
shape(air, 'M-52 0C-36 -16 -10 -20 14 -14M-68 -22C-42 -46 0 -52 32 -40', { stroke: BONE, width: 5 })
const squint = node(up, { alpha: 0 })
shape(squint, 'M22 -26L38 -17L24 -7M58 -38L46 -28L60 -22', { stroke: INK, width: 4 })
const eyes = node(up, { x: 34, y: -16 }), stare = node(eyes)
for (const x of [-3, 18]) oval(stare, [4, 4], { fill: INK }, [x, x / -3])
sea.paint(oval(eyes, [11, 12], { fill: BONE }, [-3, 0]), { stroke: INK, width: 3 })
const teeth = add('Shape', up)
sea.path(teeth, 'M-9 -55L-28 -44L-5 -38ZM-5 -37L-23 -25L-2 -20ZM-1 -19L-17 -7L2 -2Z')
sea.paint(teeth, { fill: BONE }); sea.paint(teeth, { stroke: INK, width: 3 })
// The corner of its mouth, and a nostril.
shape(up, 'M-10 -60C-5 -26 2 10 5 38C6 47 12 50 18 47M17 -82L23 -77', { stroke: INK, width: 4 })
const hides = [hide(up, 'M-10 -58C-15 -78 -15 -98 -10 -115C-8 -122 0 -123 5 -117C26 -92 47 -58 55 -26C61 0 63 26 64 60L6 62C4 14 -4 -24 -10 -58Z')]
sea.paint(oval(up, [10, 12], { fill: BONE }, [52, -25]), { stroke: INK, width: 3 })
hides.push(hide(chin, 'M-6 -30C-16 -36 -28 -27 -34 -10C-43 12 -47 34 -46 60H10C6 28 1 -2 -6 -30Z'))
shape(chin, 'M-9 -28L13 -23L-4 -12ZM-4 -11L17 -4L1 5Z', { fill: BONE })
const tongue = node(chin, { x: -4, y: 20, sy: 0.7 })
const licks = shape(tongue, 'M-8 12C-18 -20 -22 -50 -14 -66C-6 -78 10 -72 10 -56C10 -30 12 -10 16 12Z', { fill: RED })
sea.paint(licks, { stroke: INK, width: 3 })
for (const [it, d] of [[up, 'M-6 -46C-14 -22 -36 16 0 50H30Z'], [chin, 'M-6 -28C20 -22 32 20 12 50H-20Z']] as const) shape(it, d, { fill: DARK })
shape(bulk, 'M24 78L42 84M21 92L40 98M19 106L38 112', { stroke: DIM, width: 3 })
hides.push(hide(bulk, 'M-46 60C-46 38 -20 28 8 28C40 28 62 38 64 60C70 160 58 270 27 372H1C-34 270 -52 160 -46 60Z'))
/** What it has eaten. As long as it is empty one does not see it. */
const paunch = node(bulk, { x: 9, y: 185, sx: 0.6, sy: 0.6 })
hides.push(hide(paunch, 'M0 -78C40 -78 62 -36 62 6C62 52 38 82 0 82C-38 82 -62 52 -62 6C-62 -36 -40 -78 0 -78Z'))
// One sees that only when all of it is in the air.
const tail = node(bulk, { x: 14, y: 362 })
hides.push(hide(tail, 'M-13 -4C-17 24 -46 54 -70 66C-36 72 -8 62 0 44C8 62 36 72 70 66C46 54 17 24 13 -4Z'))
// The same fin that one has seen all the time, now with what is below it.
const dorsal = node(bulk, { x: 116, y: 112, turn: 90 })
shape(dorsal, SHADE, { stroke: DIM, width: 3 })
hides.push(hide(dorsal, FIN))
const ripple = node(surface, { alpha: 0 })
oval(ripple, [92, 15], { stroke: BONE, width: 3 })
// The water is dark around it, which is what makes it stand in there.
const pool = node(surface, { sx: 0, sy: 0 })
oval(pool, [152, 19], { fill: DARK })
// All drops of a spray fly at once, each to its own height, so a single size does it.
const sprays = ([[[-122, -170, 9], [40, -285, 13], [104, -130, 8]], [[-70, -240, 11], [-160, -84, 7], [146, -205, 10]]] as [number, number, number][][]).map((drops) => {
  const spray = node(surface, { sy: 0 })
  for (const [x, y, r] of drops) sea.paint(oval(spray, [r, r * 1.25], { fill: RED }, [x, y]), { stroke: DARK, width: 3 })
  return spray
})

const muzzle = node(bulk, { x: -6, y: -48 })
add('Moved', flyer, { target: muzzle })
const flies = add('Moved', flyer, { target: aim, strength: 0 })

// Water. All of it is there twice as wide as a wave more than one sees, so it can go on by one wave and begin again.
const front = node(), back = node()
for (const k of [0, 1, 2]) {
  const line = add('Shape', front)
  sea.path(line, `M${360 * (-0.64 - k * 0.07)} ${290 + k * 15}H${W + 360}`)
  const dashes = add('Dashes', sea.paint(line, { stroke: DARK })), long = 360 * (0.34 - k * 0.05)
  add('Dash', dashes, { long }); add('Dash', dashes, { long: 360 - long })
}
shape(front, wave(360, 34, 256), { fill: RED })
sea.paint(zone(MID, H + DEEP / 2, W, DEEP + 40), { fill: RED })

// The shark. It is there twice, as it swims before and behind of everything.
// Where it swims is one of two places that take turns: one is where it is now, the other one hears where the pointer goes, and is next.
const posts = [0, 1].map(() => node(world, { x: MID })), post = node(world)
const ears = [everywhere(), everywhere()], [, moves] = posts.map((target, k) => add('Moved', post, { target, strength: 1 - k }))
const hunter = node(undefined, { x: MID + 460 }), hunts = add('Moved', hunter, { target: post, copyY: false, strength: 0 })
const orbit = node(hunter, { y: 310 }), facing = node(orbit)
const fin = (color: string, lines: string, d = FIN, props: Props<'Node'> = {}) => { const it = node(facing, props); shape(it, SHADE, { stroke: lines, width: 3 }); shape(it, d, { fill: color }); return it }
// Where it comes out of the water one sees that there is a back below its fin.
const near = fin(BONE, DIM, FIN.replace('Z', 'C62 72 84 100 96 150H-104C-92 106 -72 76 -46 60Z'))
const wake = node(near, { x: 40, y: 12, sx: 0 })
shape(wake, 'M4 0H34M14 10H46', { stroke: BONE, width: 3 })

// The swimmer
/** How far it sits in the ring: the front of that hides its feet, or it would sit on a plate. */
const SUNK = 22
const swimmer = node(undefined, { x: MID, y: 204 })
const raft = node(swimmer), hands = node(raft, { y: 14, sy: 0 })
for (const x of [-35, 35]) oval(hands, [9, 11], { fill: RED }, [x, 0])
const ring = node(raft, { y: 10 })
shape(ring, STRIPES, { stroke: RED, width: 11, cap: 0 })
shape(ring, RING, { fill: BONE })
// Everything of the drop is around its feet.
const drop = node(swimmer, { y: 12 + SUNK, sx: 0.92, sy: 0.92 }), squash = node(drop), breath = node(squash)
const bones: Thing[] = []
for (const y of [0, -50, -50]) bones.push(add('Bone', bones.at(-1) ?? breath, { y }))

// What it looks with: a place in its head that the pointer pulls at, but never far.
const socket = node(undefined, { x: MID, y: 166 + SUNK })
const gaze = node(socket), looks = add('Moved', gaze, { target: aim, strength: 0 }), fears = add('Moved', gaze, { target: facing, strength: 0 }), stares = add('Moved', gaze, { target: flyer, strength: 0 })
add('Near', gaze, { target: socket, far: 5.6 })
const turned = node(socket), turns = add('Moved', turned, { target: felt, strength: 0 })
add('Near', turned, { target: socket, far: 9 })
const face = node(bones[0], { x: 2, y: -54 })
add('Moved', face, { target: turned, from: 1, to: 1, onTop: true })
const lids = node(face), blink = node(lids), mouth = node(face, { y: 25, sy: 0 })
shape(mouth, 'M-11 0C-8 -5 -6 -5 -3.5 0C-2 4 2 4 3.5 0C6 -5 8 -5 11 0', { stroke: INK, width: 4 })
const gasp = node(face, { y: 27, sx: 0, sy: 0 })
oval(gasp, [6, 8], { fill: INK })
const pupils: Thing[] = []
for (const x of [-15, 19]) {
  const pupil = node(blink, { x, y: 3 })
  add('Moved', pupil, { target: gaze, from: 1, to: 1, onTop: true })
  pupils.push(node(pupil))
  oval(pupils.at(-1)!, [5.5, 5.5 * 1.15], { fill: INK })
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
oval(hole, [61, 15], { fill: DARK }, [0, -4])
oval(hole, [78, 25], { fill: BONE })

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
// `hungry`: a tap has to wait while one state goes over into another, so it is kept.
// `high` and `dodged`: where its mouth does not get, and not where it bites. `turned`: it looks to the right. `again`: it has missed before.
// `lost`: the page says that the pointer is somewhere else.
for (const name of ['guest', 'hunting', 'close', 'busy', 'news', 'under', 'far', 'right', 'east', 'finger', 'hungry', 'high', 'dodged', 'turned', 'again', 'lost', 'sick', 'gushes', 'full']) sea.input(name, false)
// `sick`: what it has eaten of the page wants out, and `gushes` as long as that takes. `full`: there is nothing left to eat. `belly`: how much of all it has, up to 1.
sea.input('belly', 0)
sea.input('turn', 'trigger')
sea.input('spit', 'trigger')
sea.input('splash', 'trigger')
sea.input('bites', 0)
// What the page is told: that it wants to know where the pointer is, that it comes up there, that it has it, and to which side that comes out again.
const [aims, comes, caught, spatLeft, spatRight] = ['aims', 'comes', 'caught', 'spat left', 'spat right'].map((name) => sea.add('Event', undefined, { name })) as [Thing<'Event'>, Thing<'Event'>, Thing<'Event'>, Thing<'Event'>, Thing<'Event'>]

// Whoever was here is not forgotten at once.
once('nothing', 60)
sea.layer('guest', [
  { name: 'nobody', animation: 'nothing', acts: [{ set: 'guest', to: false }], links: [{ to: 'somebody', when: [['came']] }] },
  { name: 'somebody', animation: 'nothing', acts: [{ set: 'guest', to: true }], links: [{ to: 'gone', when: [['here', '=', false]] }] },
  { name: 'gone', animation: 'wait', links: [{ to: 'somebody', when: [['came']] }, { to: 'nobody', after: 'end' }] },
])
once('wait', 300)

// Its eyes: with nobody there, it looks around as it always did.
const none = [[looks, 0], [turns, 0], [pulls, 0], [stares, 0]] as const
loop('look around', LOOP, ...none.map(([it, x]): Track => [it, 'strength', x]), [gaze, 'x', [[0, 0, 'hold'], [40, 0, out], [48, 5, 'hold'], [240, 5, out], [250, 0, 'hold'], [330, 0, out], [338, -5, 'hold'], [440, -5, out], [448, 0]]], [gaze, 'y', [[0, 0, 'hold'], [40, 0, out], [48, 1, 'hold'], [240, 1, out], [250, 2, 'hold'], [330, 2, out], [338, 0]]],
  [lure, 'x', [[0, MID, 'hold'], [44, MID, both], [84, MID + 150, 'hold'], [246, MID + 150, both], [290, MID, 'hold'], [334, MID, both], [374, MID - 150, 'hold'], [440, MID - 150, both], [LOOP, MID]]])
const looking = (...x: [number, number, number, number]): Track[] => [...none.map(([it], i): Track => [it, 'strength', x[i]!]), [gaze, 'x', 0], [gaze, 'y', 0]]
once('look', 60, ...looking(0.06, 0.035, 1, 0))
// While something happens it does not look away from that.
once('stare', 60, ...looking(0, 0.035, 1, 0.09))
sea.layer('eyes', [
  { name: 'alone', animation: 'look around', links: [{ to: 'stares', when: [['busy']], ms: 160, ease: out }, { to: 'looks', when: [['guest']], ms: 220, ease: out, early: true }] },
  { name: 'looks', animation: 'look', links: [{ to: 'stares', when: [['busy']], ms: 160, ease: out }, { to: 'alone', when: [['guest', '=', false]], ms: 600, ease: both, early: true }] },
  { name: 'stares', animation: 'stare', links: [{ to: 'looks', when: [['busy', '=', false]], ms: 300, ease: both }] },
])

// The shark, as long as one sees no more than its fin. It is in no hurry. To the other row, around, or to another place it goes under water only.
const R = 150, GONE = 350
const idle = (['sx', 'sy'] as const).map((s): Track => [orbit, s, 1])
const beats = (from: number, to: number, frames: number, n: number): Key[] => Array.from({ length: n + 1 }, (_, i): Key => [Math.round((i * frames) / n), from + ((to - from) * i) / n, [0.4, 0.22, 0.6, 0.78]])
const wags = (way: number, frames: number, n: number): Key[] => Array.from({ length: n + 1 }, (_, i): Key => [Math.round((i * frames) / n), way * (i % 2 ? 0.9 : 1), soft])
loop('cruise', LOOP, [hunts, 'strength', 0], [orbit, 'x', 0], ...idle, [near, 'alpha', 1], [far, 'alpha', 0], [wake, 'sx', 0], [facing, 'sx', wags(1, LOOP, 6)],
  [hunter, 'x', [[0, MID + 460, linear], [150, MID + 320, soft], [240, MID + 290, soft], [420, MID + 470, linear], [LOOP, MID + 460]]],
  [orbit, 'y', [[0, GONE, [0.2, 0.5, 0.4, 1]], [66, 206, soft], [170, 210, soft], [236, GONE, 'hold'], [LOOP, GONE]]], [facing, 'turn', [[0, 8, soft], [70, -3, soft], [160, 2, soft], [236, -14]]])
once('notice', 40, [facing, 'turn', [[0, 0, out], [10, 9, soft], [22, -5, soft], [40, 0]]], [orbit, 'y', [[0, 206, out], [14, 194, soft], [40, 208]]])
const LAP = 236
const pass = (name: string, way: 1 | -1, y: number, size: number) => once(name, LAP,
  [hunts, 'strength', 1], [orbit, 'x', beats(way * R, way * -R, LAP, 4)],
  [orbit, 'y', [[0, GONE, [0.2, 0.5, 0.4, 1]], [58, y, soft], [104, y + 6, soft], [150, y - 1, soft], [176, y + 3, [0.6, 0, 0.8, 0.6]], [LAP, GONE]]],
  ...(['sx', 'sy'].map((s): Track => [orbit, s, size])),
  [facing, 'sx', wags(way, LAP, 6)], [facing, 'turn', [[0, way * 12, soft], [58, way * -3, soft], [110, way * 2, soft], [168, way * -3, soft], [LAP, way * -20]]],
  [near, 'alpha', way > 0 ? 1 : 0], [far, 'alpha', way > 0 ? 0 : 1], [wake, 'sx', [[0, 0, 'hold'], [30, 0, soft], [60, 0.8, soft], [104, 0]]])
pass('before', 1, 212, 1.12)
pass('behind', -1, 186, 0.82)
once('sink', 60, [orbit, 'y', GONE], [wake, 'sx', 0])

// How it eats. All of it is told in frames. It spits 1.8 seconds after the pointer is caught, and that needs up to 0.9 to fly back.
const { over } = ease, SHY = 1e5, listening: Track = [hearing, 'x', MID], deaf: Track = [hearing, 'x', SHY]
type By = Key['2']
const jaws = (...keys: [frame: number, open: number, by?: By][]): Track[] => [[upper, 'turn', keys.map(([t, x, by]): Key => [t, x * 30, by])], [lower, 'turn', keys.map(([t, x, by]): Key => [t, x * -46, by])]]
const scales = (it: Thing, ...keys: [frame: number, x: number, y: number, by?: By][]): Track[] => [[it, 'sx', keys.map(([t, x, , by]): Key => [t, x, by])], [it, 'sy', keys.map(([t, , y, by]): Key => [t, y, by])]]
/** A key every two frames, for what trembles. */
const shaking = (from: number, to: number, x: number, by: number): Key[] => Array.from({ length: (to - from) / 2 }, (_, i): Key => [from + i * 2, x + (i % 2 ? by : -by), linear])
const plain: Track[] = [[squint, 'alpha', 0], [sparks, 'alpha', 0], [eyes, 'alpha', 1], ...scales(eyes, [0, 1, 1])]

once('lurk', 62, [shows, 'strength', 0], ...scales(pool, [0, 0, 0]), [orbit, 'y', GONE], [wake, 'sx', 0], listening, [leaps, 'strength', 0], [dip, 'y', 0],
  ...bubble.flatMap((it, i) => { const t = 26 + i * 8; return [...scales(it, [0, 0, 0, 'hold'], [t, 0, 0, out], [t + 9, 1, 1, 'hold'], [t + 14, 1, 1, out], [t + 16, 1.5, 1.5, 'hold'], [t + 17, 0, 0]), [it, 'y', [[t, 8, soft], [t + 14, -5]]] as Track] }))
// Up in a sixth of a second, and shut. Then it hangs there and is content.
const snap = [[0, 0.9, 1.16, 'hold'], [11, 0.9, 1.16, linear], [15, 1.22, 0.8, soft], [22, 0.95, 1.07, soft], [30, 1.03, 0.98, soft]] as [number, number, number, By][]
/** Frames of the bite. At the first one its jaws are about to shut: that is when it turns out whether there is something in between. At the second one it knows, and until then both look the same. */
const SHUT = 11, KNOWS = 36
const part = (from: number, to: number, tracks: Track[]) => tracks.map(([it, what, keys]): Track => {
  if (!Array.isArray(keys)) return [it, what, keys]
  const i = keys.findLastIndex(([t]) => t <= from), [t, x, by] = keys[i]!
  if (t !== from && by !== 'hold' && i < keys.length - 1) throw new Error(`${what} is on its way at ${from}`)
  return [it, what, [[0, x, by], ...keys.slice(i + 1).filter(([t]) => t <= to).map(([t, x, by]): Key<number | string> => [t - from, x, by])]]
})
const bite: Track[] = [deaf, [leaps, 'strength', [[0, 0, [0.3, 0.3, 0.5, 1]], [SHUT, 1, 'hold'], [KNOWS, 1, [0.6, 0, 0.9, 0.7]], [50, 0]]],
  ...scales(pool, [0, 0.4, 0.4, out], [SHUT, 1, 1, 'hold'], [KNOWS, 1, 1, soft], [50, 0.9, 0.9]), ...jaws([0, 0.4, out], [7, 1.1, 'hold'], [SHUT, 1.1, linear], [14, -0.07, soft], [18, 0]), [tongue, 'sy', 0.7],
  [tail, 'turn', [[0, 0, soft], [SHUT, 14, soft], [16, -26, soft], [21, 24, soft], [26, -22, soft], [31, 16, soft], [KNOWS, 0]]], [dip, 'x', 0], [stare, 'x', 0], [dip, 'y', [[0, 0, 'hold'], [SHUT, 0, out], [18, -18, soft], [KNOWS, -10, ease.in], [50, 0]]],
  [tilt, 'turn', [[0, 7, out], [SHUT, -3, soft], [26, 3, soft], [KNOWS, 0, ease.in], [50, -26]]], ...scales(bulk, ...snap, [KNOWS, 1, 1, soft], [48, 0.92, 1.1]), ...plain]
once('leap', SHUT, ...part(0, SHUT, bite))
once('shut', KNOWS - SHUT, ...part(SHUT, KNOWS, bite))
once('gulp', 50 - KNOWS, ...part(KNOWS, 50, bite))
// There is nothing in its mouth. It looks for that on both sides, and would rather not have been seen.
once('huh', 94, deaf, [leaps, 'strength', [[0, 1, 'hold'], [48, 1, soft], [88, 0]]], ...scales(pool, [0, 1, 1, 'hold'], [78, 1, 1, soft], [94, 0, 0]), ...jaws([0, 0]), [dip, 'y', -10], [tilt, 'turn', [[0, 0, soft], [6, -3, 'hold'], [9, -3, soft], [16, 4, soft], [48, 0]]], ...scales(bulk, [0, 1, 1]),
  [squint, 'alpha', 0], [sparks, 'alpha', 0], [eyes, 'alpha', 1], [stare, 'x', [[0, 0, out], [4, -4, 'hold'], [9, -4, out], [15, 4]]], ...scales(eyes, [0, 1, 1, 'hold'], [5, 1, 1, out], [8, 1.1, 0.1, out], [15, 1.15, 1.2, 'hold'], [31, 1.15, 1.2, out], [34, 1.1, 0.1, out], [39, 1, 0.75]))
// With letters in its mouth it chews twice where it is, and is gone: somebody may want to feed it.
once('munch', 44, deaf, [leaps, 'strength', [[0, 1, 'hold'], [30, 1, [0.6, 0, 0.9, 0.7]], [44, 0]]], ...scales(pool, [0, 1, 1, 'hold'], [30, 1, 1, soft], [44, 0.9, 0.9]), ...jaws([0, 0, soft], [6, 0.36, soft], [12, 0, soft], [18, 0.36, soft], [24, 0]),
  [dip, 'y', [[0, -10, soft], [6, -16, soft], [12, -6, soft], [18, -16, soft], [24, -6, soft], [30, -10, ease.in], [44, 0]]], [tilt, 'turn', [[0, 0, soft], [12, 4, soft], [24, -4, soft], [30, 0, ease.in], [44, -26]]],
  ...scales(bulk, [0, 1, 1, soft], [6, 0.97, 1.03, soft], [12, 1.07, 0.95, soft], [18, 0.97, 1.03, soft], [24, 1.07, 0.95, soft], [30, 1, 1, soft], [42, 0.92, 1.1]), [squint, 'alpha', 0], [sparks, 'alpha', 0], [eyes, 'alpha', 1], ...scales(eyes, [0, 1, 1, out], [5, 1.05, 0.45]), [stare, 'x', 0])
const POSE = -55, HIGH = -214
once('chew', 46, deaf, [shows, 'strength', 1], ...scales(pool, [0, 0.9, 0.9, out], [16, 1, 1]), [leaps, 'strength', 0], [tilt, 'turn', [[0, POSE + 30, 'hold'], [8, POSE + 30, out], [18, POSE - 6, soft], [26, POSE]]],
  [dip, 'y', [[0, 0, 'hold'], [8, 0, out], [17, HIGH - 14, soft], [24, HIGH, soft], ...[27, 31, 36, 40, 45].map((t, i): Key => [t, HIGH + (i % 2 ? -3 : 6), soft])]],
  ...jaws([0, 0, 'hold'], ...[18, 23, 27, 31, 36, 40, 45].map((t, i): [number, number, By] => [t, i % 2 ? 0.34 : 0, soft])), ...scales(bulk, [0, 0.94, 1.08, 'hold'], [8, 0.94, 1.08, soft], [20, 1, 1, soft], ...[27, 31, 36, 40, 45].map((t, i): [number, number, number, By] => [t, i % 2 ? 0.99 : 1.08, i % 2 ? 1.01 : 0.94, soft])),
  [squint, 'alpha', 0], [sparks, 'alpha', 0], ...scales(eyes, [0, 1.05, 0.5]), [stare, 'x', [[0, -3, soft], [24, 3, soft], [45, -3]]])
/** When it goes out again, in frames of what comes after the chewing. */
const SPIT = 22, SICK = '#c3cf96'
const leaves = (tail: Key[]): Track => [dip, 'y', [[0, HIGH, soft], [14, HIGH, soft], [SPIT - 2, HIGH + 34, linear], [SPIT + 2, HIGH - 26, soft], [SPIT + 14, HIGH, soft], ...tail, [96, HIGH, [0.5, -0.3, 0.8, 0.6]], [124, 20]]]
once('yuck', 126, ...scales(pool, [0, 1, 1, 'hold'], [98, 1, 1, soft], [126, 0, 0]), leaves([]),
  [tilt, 'turn', [[0, POSE, out], ...shaking(4, 16, POSE, 5), [16, POSE, soft], [SPIT - 2, POSE - 13, linear], [SPIT + 2, POSE + 34, soft], [SPIT + 14, POSE + 14, soft], ...[44, 51, 58, 65].map((t, i): Key => [t, POSE + (i % 2 ? 2 : 24), soft]), [74, POSE + 8]]],
  ...jaws([0, 0, out], [3, 0.12, 'hold'], [16, 0.12, soft], [SPIT - 2, -0.1, linear], [SPIT + 2, 1.05, soft], [SPIT + 12, 0.55, 'hold'], [72, 0.55, soft], [82, 0]),
  ...scales(bulk, [0, 1.06, 0.95, out], [3, 0.88, 1.14, soft], [14, 0.92, 1.1, soft], [SPIT - 2, 1.24, 0.8, linear], [SPIT + 2, 0.86, 1.2, soft], [SPIT + 14, 1.04, 0.97, soft], [48, 1, 1]),
  [squint, 'alpha', [[0, 0, 'hold'], [8, 1, 'hold'], [60, 0]]], [eyes, 'alpha', [[0, 1, 'hold'], [8, 0, 'hold'], [60, 1]]], ...scales(eyes, [0, 1.05, 0.5, out], [3, 1.4, 1.4, 'hold'], [60, 1.05, 0.5, out], [72, 1, 1]), [stare, 'x', 0],
  [sparks, 'alpha', [[0, 0, 'hold'], [6, 1, 'hold'], [9, 0, 'hold'], [11, 1, 'hold'], [14, 0]]],
  ...hides.map((it): Track => [it, 'color', [[0, BONE, 'hold'], [4, BONE, linear], [12, SICK, 'hold'], [44, SICK, linear], [80, BONE]]]),
  [tongue, 'sy', [[0, 0.7, 'hold'], [SPIT, 0.7, out], [30, 1.35, soft], [44, 1.2, soft], [51, 1.4, soft], [58, 1.2, soft], [65, 1.35, soft], [80, 0.7]]])
// This time it tastes. It does not stay down, though.
once('burp', 126, ...scales(pool, [0, 1, 1, 'hold'], [98, 1, 1, soft], [126, 0, 0]), leaves([[40, HIGH + 4, soft]]),
  [tilt, 'turn', [[0, POSE, soft], [6, POSE + 22, soft], [14, POSE - 4, soft], [SPIT - 2, POSE - 18, linear], [SPIT + 2, POSE + 30, linear], ...shaking(SPIT + 4, 52, POSE + 20, 3), [54, POSE + 10, soft], [70, POSE]]],
  ...jaws([0, 0, 'hold'], [SPIT - 2, 0, linear], [SPIT + 2, 0.95, linear], ...shaking(SPIT + 4, 52, 0.8, 0.12).map(([t, x]): [number, number, By] => [t, x, linear]), [56, 0]),
  ...scales(bulk, [0, 1.06, 0.95, soft], [6, 0.9, 1.12, soft], [14, 1.2, 0.86, soft], [SPIT - 2, 1.3, 0.8, linear], [SPIT + 2, 0.88, 1.16, soft], [52, 0.95, 1.05, soft], [64, 1, 1]),
  [air, 'alpha', [[0, 0, 'hold'], [SPIT + 2, 1, 'hold'], [46, 1, linear], [54, 0]]], ...scales(air, ...[24, 34, 44].flatMap((t): [number, number, number, By][] => [[t, 0.6, 0.6, out], [t + 9, 1.15, 1.15, 'hold']])),
  [squint, 'alpha', 0], [sparks, 'alpha', 0], [eyes, 'alpha', 1], ...scales(eyes, [0, 1.05, 0.5, 'hold'], [6, 1.1, 0.1, 'hold'], [13, 1.1, 0.1, out], [17, 1.35, 1.35, 'hold'], [52, 1.35, 1.35, out], [58, 1.05, 0.3]), [stare, 'x', 0], [tongue, 'sy', [[0, 0.7, 'hold'], [SPIT, 0.7, out], [30, 1.1, 'hold'], [52, 1.1, out], [58, 0.7]]])

// If it has more to give than fits into one time, it goes on in here, and shakes. The last bit comes when it believes that it is over.
loop('spout', 24, deaf, [shows, 'strength', 1], [leaps, 'strength', 0], ...scales(pool, [0, 1, 1]), [dip, 'y', [[0, HIGH - 8, soft], [12, HIGH + 8, soft], [24, HIGH - 8]]], [tilt, 'turn', [...shaking(0, 24, POSE + 24, 3), [24, POSE + 21]]],
  ...jaws([0, 1.1, soft], [12, 0.85, soft], [24, 1.1]), ...scales(bulk, [0, 0.9, 1.14, soft], [12, 1.12, 0.92, soft], [24, 0.9, 1.14]), [squint, 'alpha', 1], [eyes, 'alpha', 0], ...scales(eyes, [0, 1.05, 0.5]), [stare, 'x', 0], [sparks, 'alpha', 0],
  ...hides.map((it): Track => [it, 'color', SICK]), [tongue, 'sy', [[0, 1.4, soft], [12, 1.15, soft], [24, 1.4]]])
once('recover', 112, ...scales(pool, [0, 1, 1, 'hold'], [84, 1, 1, soft], [112, 0, 0]), [dip, 'y', [[0, HIGH, 'hold'], [82, HIGH, [0.5, -0.3, 0.8, 0.6]], [110, 20]]],
  [tilt, 'turn', [[0, POSE + 20, soft], [14, POSE + 4, soft], [23, POSE - 6, linear], [27, POSE + 30, soft], [42, POSE + 8]]], ...jaws([0, 0.9, soft], [12, 0, 'hold'], [23, 0, linear], [26, 0.95, soft], [38, 0]),
  ...scales(bulk, [0, 1, 1, soft], [14, 1, 1, soft], [23, 1.16, 0.87, linear], [27, 0.9, 1.12, soft], [42, 1, 1]), [squint, 'alpha', [[0, 1, 'hold'], [10, 0]]], [eyes, 'alpha', [[0, 0, 'hold'], [10, 1]]],
  ...scales(eyes, [0, 1.05, 0.5, 'hold'], [18, 1.05, 0.5, out], [23, 1.35, 1.35, 'hold'], [56, 1.35, 1.35, out], [62, 1, 1]), [stare, 'x', 0], [sparks, 'alpha', 0], ...hides.map((it): Track => [it, 'color', [[0, SICK, 'hold'], [36, SICK, linear], [72, BONE]]]), [tongue, 'sy', [[0, 1.3, soft], [12, 0.7]]])

const dives: By = [0.6, 0, 0.9, 0.6], bored: Link = { to: 'sinks', when: [['guest', '=', false]], ms: 800, ease: dives }, away: Link = { to: 'sinks', when: [['far']], ms: 800, ease: dives }
const home: Link = { to: 'cruises', after: 'end', when: [['guest', '=', false]] }
const starts: Act[] = [{ set: 'under', to: false }, { set: 'far', to: false }, { set: 'hunting', to: true }], hidden: Act[] = [{ set: 'under', to: true }]
const under: Track[] = [[shows, 'strength', 0], ...scales(pool, [0, 0, 0]), [orbit, 'y', GONE], [dip, 'y', 0], [leaps, 'strength', 0], listening]
once('gone', 40, ...under)
once('wait for more', 90, ...under)
once('pounce', 20, ...under, [wake, 'sx', 0], ...bubble.flatMap((it, i) => [...scales(it, ...(i ? [[0, 0, 0]] : [[0, 0, 0, out], [8, 1, 1, 'hold'], [14, 1.5, 1.5, 'hold'], [15, 0, 0]]) as [number, number, number, By][]), [it, 'y', 0] as Track]))
/** A second click on the way up is part of the first one. Later ones are for the next bite. */
const forgets: Act = { set: 'hungry', to: false }
const aiming: Act[] = [{ tell: aims }, { set: 'busy', to: true }, { set: 'hunting', to: false }, forgets]
sea.layer('shark', [
  { name: 'cruises', animation: 'cruise', acts: [{ set: 'hunting', to: false }], links: [{ to: 'notices', when: [['guest']], ms: 500, ease: both }] },
  { name: 'notices', animation: 'notice', links: [{ to: 'sinks', after: 'end', ms: 800, ease: dives }] },
  { name: 'sinks', animation: 'sink', acts: [{ set: 'hunting', to: false }], links: [{ to: 'gone', after: 'end' }] },
  { name: 'gone', animation: 'gone', acts: [...hidden, { set: 'busy', to: false }, { set: 'full', to: false }, { set: 'again', to: false }], links: [home, { to: 'behind', after: 'end', when: [['right']] }, { to: 'before', after: 'end' }] },
  { name: 'before', animation: 'before', acts: starts, links: [bored, away, { to: 'turns right', after: 'end' }] },
  { name: 'behind', animation: 'behind', acts: starts, links: [bored, away, { to: 'turns left', after: 'end' }] },
  { name: 'turns right', animation: 'gone', acts: hidden, links: [home, { to: 'before', after: 'end', when: [['far'], ['right', '=', false]] }, { to: 'behind', after: 'end' }] },
  { name: 'turns left', animation: 'gone', acts: hidden, links: [home, { to: 'behind', after: 'end', when: [['far'], ['right']] }, { to: 'before', after: 'end' }] },
  { name: 'lurks', animation: 'lurk', acts: aiming, links: [{ to: 'leaps', after: 'end' }] },
  { name: 'leaps', animation: 'leap', acts: [{ tell: comes }, { set: 'lost', to: false }, { fire: 'splash' }], links: [...([[['high'], ['finger', '=', false]], [['dodged']], [['here', '=', false], ['finger', '=', false]]] as Test[][]).map((when): Link => ({ to: 'snaps', after: 'end', when })), { to: 'eats', after: 'end' }] },
  { name: 'eats', animation: 'shut', acts: [{ tell: caught }], links: [{ to: 'stares', after: 'end', when: [['lost']] }, { to: 'gulps', after: 250, when: [['finger'], ['hungry'], ['lost', '=', false]], ms: 60 }, { to: 'munches', after: 'end', when: [['finger']] }, { to: 'gulps', after: 'end' }] },
  { name: 'snaps', animation: 'shut', links: [{ to: 'stares', after: 'end' }] },
  // It tries once more, at the place where the pointer has gone. Then it gives up.
  { name: 'stares', animation: 'huh', acts: [forgets], links: [{ to: 'tries again', after: 'end', when: [['again', '=', false], ['here'], ['high', '=', false], ['finger', '=', false]] }, { to: 'gone', after: 'end' }] },
  { name: 'tries again', animation: 'lurk', acts: [{ tell: aims }, { set: 'again', to: true }], links: [{ to: 'leaps', after: 'end' }] },
  // Letters of the page stay down for a while, and the next bite comes quickly.
  { name: 'munches', animation: 'munch', links: [{ to: 'gulps', when: [['hungry']], ms: 80 }, { to: 'waits', after: 'end' }] },
  { name: 'waits', animation: 'wait for more', acts: [...hidden, { fire: 'turn' }, { tell: aims }], links: [{ to: 'pounces', when: [['hungry']] }, { to: 'seethes', when: [['sick']] }, { to: 'fizzes', when: [['full']] }, { to: 'gone', after: 'end' }] },
  { name: 'pounces', animation: 'pounce', acts: [...aiming, { fire: 'turn' }], links: [{ to: 'leaps', after: 'end' }] },
  { name: 'gulps', animation: 'gulp', links: [{ to: 'waits', after: 'end', when: [['finger']] }, { to: 'chews', after: 'end' }] },
  // Then all of them want out at once.
  { name: 'seethes', animation: 'lurk', acts: aiming, links: [{ to: 'is sick', after: 'end' }] },
  { name: 'is sick', animation: 'chew', acts: [{ tell: comes }, { fire: 'turn' }, { fire: 'splash' }], links: [{ to: 'heaves', after: 'end' }] },
  { name: 'heaves', animation: 'yuck', acts: [{ set: 'sick', to: false }, { fire: 'spit' }], links: [{ to: 'spouts', after: 600, when: [['gushes']], ms: 90 }, { to: 'gone', after: 'end' }] },
  { name: 'spouts', animation: 'spout', links: [{ to: 'recovers', when: [['gushes', '=', false]], ms: 120 }] },
  { name: 'recovers', animation: 'recover', links: [{ to: 'gone', after: 'end' }] },
  { name: 'fizzes', animation: 'pounce', acts: aiming, links: [{ to: 'bloats', after: 'end' }] },
  { name: 'bloats', animation: 'chew', acts: [{ set: 'full', to: false }, { fire: 'turn' }, { fire: 'splash' }], links: [{ to: 'belches', after: 'end' }] },
  { name: 'belches', animation: 'burp', links: [{ to: 'gone', after: 'end' }] },
  { name: 'chews', animation: 'chew', acts: [{ fire: 'turn' }, { fire: 'splash' }], links: [{ to: 'burps', after: 'end', when: [['bites', '=', 1]] }, { to: 'spits', after: 'end' }] },
  { name: 'spits', animation: 'yuck', acts: [{ set: 'bites', to: 1 }, forgets, { fire: 'spit' }], links: [{ to: 'gone', after: 'end' }] },
  { name: 'burps', animation: 'burp', acts: [{ set: 'bites', to: 0 }, forgets, { fire: 'spit' }], links: [{ to: 'gone', after: 'end' }] },
], (['sick seethes', 'hungry lurks', 'full fizzes'].map((it): Link => { const [when, to] = it.split(' '); return { to: to!, when: [[when!], ['busy', '=', false]], ms: 520, ease: dives } })))

// How round it is, in four steps.
const ROUND = [0.02, 0.25, 0.6]
;[0.6, 1, 1.36, 1.75].forEach((size, i) => once(`belly ${i}`, 60, ...scales(paunch, [0, size, 0.55 + size * 0.45])))
sea.layer('belly', [0, 1, 2, 3].map((i) => ({ name: `belly ${i}`, animation: `belly ${i}`, links: [...(i < 3 ? [{ to: `belly ${i + 1}`, when: [['belly', '>', ROUND[i]!]] as Test[], ms: 260, ease: over }] : []), ...(i ? [{ to: `belly ${i - 1}`, when: [['belly', '<', ROUND[i - 1]!]] as Test[], ms: 260, ease: over }] : [])] })))

once('splash', 48, ...sprays.flatMap((it, i): Track[] => [[it, 'sx', [[0, 0.2, 'hold'], [i * 4 + 1, 0.2, [0.2, 0.5, 0.6, 1]], [i * 4 + 40, 0.85]]], [it, 'sy', [[0, 0, 'hold'], [i * 4 + 1, 0, rise], [i * 4 + 21, 0.85, fall], [i * 4 + 40, 0]]]]),
  ...scales(ripple, [0, 0.4, 0.4, out], [48, 1.4, 1.4]), [ripple, 'alpha', [[0, 1, 'hold'], [16, 1, linear], [48, 0]]])
sea.layer('water', ['flat', 'splash'].map((name) => ({ name, ...(name === 'splash' && { animation: name }), links: [{ to: 'splash', when: [['splash']] as Test[] }] })))

const takes = (k: 0 | 1): Track[] => [[moves!, 'strength', k], [ears[k]!, 'x', SHY], [ears[1 - k]!, 'x', MID]]
once('first', 60, ...takes(0))
once('second', 60, ...takes(1))
const swaps = (to: string): Link[] => [{ to, when: [['under'], ['news']] }]
sea.layer('post', [
  { name: 'first', animation: 'first', acts: [{ set: 'news', to: false }], links: swaps('second') },
  { name: 'second', animation: 'second', acts: [{ set: 'news', to: false }], links: swaps('first') },
])

// It looks to where the pointer has gone meanwhile, and turns while nobody sees it.
once('to left', 60, [flip, 'sx', 1])
once('to right', 60, [flip, 'sx', -1])
sea.layer('side', [
  { name: 'to left', animation: 'to left', acts: [{ set: 'turned', to: false }], links: [{ to: 'to right', when: [['turn'], ['east']] }] },
  { name: 'to right', animation: 'to right', acts: [{ set: 'turned', to: true }], links: [{ to: 'to left', when: [['turn'], ['east', '=', false]] }] },
])

// The way back of the pointer. From here on it is the page's, but the drop looks there.
once('in the bag', SPIT, [flies, 'strength', 0])
once('out', 90, [flies, 'strength', [[0, 0, both], [10, 1]]])
sea.layer('arrow', [
  { name: 'in the bag', animation: 'in the bag', links: [{ to: 'comes', when: [['spit']] }] },
  { name: 'comes', animation: 'in the bag', links: [{ to: 'right', after: 'end', when: [['turned']] }, { to: 'left', after: 'end' }] },
  ...([['left', spatLeft], ['right', spatRight]] as const).map(([name, tell]): State => ({ name, animation: 'out', acts: [{ tell }], links: [{ to: 'in the bag', after: 'end' }] })),
])

once('mouse', 60, [jumps, 'strength', 0])
once('finger', 60, [jumps, 'strength', 1])
sea.layer('finger', [
  { name: 'mouse', animation: 'mouse', links: [{ to: 'finger', when: [['finger']] }] },
  { name: 'finger', animation: 'finger', links: [{ to: 'mouse', when: [['finger', '=', false]] }] },
])

// How it feels
const big = (x: number): Track[] => pupils.flatMap((it) => scales(it, [0, x, x]))
const easy: Track[] = [[squash, 'x', 0], [fears, 'strength', 0], [mouth, 'sy', 0], [hands, 'sy', 0], [raft, 'y', 0], ...scales(gasp, [0, 0, 0]), ...big(1)]
once('calm', 60, ...scales(squash, [0, 1, 1]), ...easy, ...scales(lids, [0, 1, 1]))
// It makes itself small, holds on, and shivers.
loop('worried', 8, ...scales(squash, [0, 1.07, 0.84]), [squash, 'x', [[0, -0.7, soft], [4, 0.7, soft], [8, -0.7]]], ...scales(lids, [0, 1.1, 1.18]), [fears, 'strength', 0.1], [mouth, 'sy', 1], [hands, 'sy', 1], [raft, 'y', -3], ...scales(gasp, [0, 0, 0]), ...big(1))
once('shocked', 60, ...scales(squash, [0, 0.95, 1.07]), [squash, 'x', 0], ...scales(lids, [0, 1.28, 1.34]), [fears, 'strength', 0], [mouth, 'sy', 0], [hands, 'sy', 1], [raft, 'y', 0], ...scales(gasp, [0, 1, 1]), ...big(0.68))
once('relieved', 80, ...easy,
  ...scales(squash, [0, 1.02, 0.94, soft], [22, 0.94, 1.09, soft], [46, 1.09, 0.9, soft], [66, 0.98, 1.02, soft], [80, 1, 1]), [lids, 'sx', 1], [lids, 'sy', [[0, 1.1, both], [18, 0.1, 'hold'], [52, 0.1, out], [64, 1]]])
loop('panic', 6, ...scales(squash, [0, 1.12, 0.76]), [squash, 'x', [[0, -1.8, soft], [3, 1.8, soft], [6, -1.8]]], ...scales(lids, [0, 1.3, 1.36]), [fears, 'strength', 0.1], [mouth, 'sy', 0], [hands, 'sy', 1], [raft, 'y', -5], ...scales(gasp, [0, 1.25, 1.35]), ...big(0.55))
const dread: Link = { to: 'dreads', when: [['belly', '>', ROUND[0]!]], ms: 280, ease: over }
const gasps: Link = { to: 'shocked', when: [['busy']], ms: 220, ease: over }, worry = [['close'], ['hunting']] as Test[]
sea.layer('mood', [
  { name: 'calm', animation: 'calm', links: [gasps, dread, { to: 'worried', when: worry, ms: 280, ease: over, early: true }] },
  { name: 'worried', animation: 'worried', links: [gasps, dread, ...['close', 'guest'].flatMap((name): Link[] => [{ to: 'relieved', after: 1500, when: [[name, '=', false]], ms: 160 }, { to: 'calm', when: [[name, '=', false]], ms: 400, ease: over, early: true }])] },
  // As long as the shark has something in it, there is more to come.
  { name: 'dreads', animation: 'worried', links: [gasps, { to: 'panics', when: [['belly', '>', 0.4]], ms: 200 }, { to: 'relieved', when: [['belly', '<', ROUND[0]!]], ms: 160 }] },
  { name: 'panics', animation: 'panic', links: [gasps, { to: 'relieved', when: [['belly', '<', ROUND[0]!]], ms: 160 }] },
  { name: 'shocked', animation: 'shocked', links: [{ ...dread, when: [...dread.when!, ['busy', '=', false]] }, { to: 'relieved', when: [['busy', '=', false]], ms: 160 }] },
  { name: 'relieved', animation: 'relieved', links: [gasps, dread, { to: 'calm', after: 'end' }] },
])

// What it hears
const all = everywhere(), heard = ['enter', 'move', 'down'] as const, sides = [['left', -1], ['right', 1]] as const
sea.listen(all, [...heard], { align: aim }, { set: 'here', to: true }, { fire: 'came' })
sea.listen(all, ['exit'], { set: 'here', to: false })
sea.listen(all, ['click'], { set: 'hungry', to: true })
ears.forEach((it, k) => sea.listen(it, [...heard], { align: posts[k]! }, { set: 'news', to: true }))
sea.listen(zone(MID, 0, 560, TALL), [...heard], { set: 'close', to: true })
sea.listen(zone(0, 0, 640, 2 * TALL, hunter), [...heard], { set: 'far', to: false })
for (const [way, side] of sides) {
  sea.listen(zone(MID + side * (280 + 1000), 0, 2000, TALL), [...heard], { set: 'close', to: false })
  sea.listen(zone(side * (320 + 2000), 0, 4000, 2 * TALL, hunter), [...heard], { set: 'far', to: true })
  sea.listen(zone(side * 2000, 0, 4000, 2 * TALL, hunter), [...heard], { set: 'right', to: way === 'right' })
  // It spits to where the pointer has gone, and to the drop if it has not moved.
  sea.listen(zone(MID + side * 1000, 0, 2000, TALL), ['down'], { set: 'east', to: way === 'left' })
  sea.listen(zone(side * 2012, 0, 4000, 2 * TALL, mark), ['move'], { set: 'east', to: way === 'right' })
}
for (const [side, y] of [[true, -1000], [false, 1000]] as const) sea.listen(zone(MID, REACH - TOOTH + y, W, 2000), [...heard], { set: 'high', to: side })
sea.listen(inMouth, [...heard], { set: 'dodged', to: false })
for (const it of beside) sea.listen(it, [...heard], { set: 'dodged', to: true })
// While it is under water it aims anew with every move. Once it comes up it stays where it is, and `dodged` stays, too, until the next move:
// whoever has moved and then stands still is not where it bites.
sea.listen(hearing, [...heard], { align: mark }, { set: 'dodged', to: false })
