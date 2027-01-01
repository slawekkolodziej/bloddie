/**
 * A heart runs along a 12-beat cardiogram (4608 px per loop, wider than a 4K display) and jumps over every beat.
 * Three checkpoints (`384`, `768`, `1152`) each have a matching panting-rest segment at the end of the timeline
 * with the exact same ECG line offset and running stride phase, so the heart can rest near wherever you stop scrolling
 * with zero jump-cut on the line.
 */
import { BONE, circle, DARK, draw, type Ease, ease, group, hatch, INK, type Key, layer, type Point, RED, scene, smooth } from './lottie.ts'
import { PULSE_LOOP, PULSE_REST, PULSE_STOPS, PULSE_TOTAL } from './pulse-times.ts'

/** As wide as large windows are: a picture that has to grow to fill one loses its top, and with it the heart in the air. */
const WIDE = 3840
const GROUND = 326, HEART = 1214, HIP = 290
/** How far it runs in a frame. */
const PACE = 4

interface Jump { top: number; half: number; high: number; peak: number }
/**
 * Twelve varied beats arranged in three 384-frame chunks (`0..384`, `384..768`, `768..1152`).
 * Each checkpoint sits in the middle of a ~110-frame flat stretch with `way(cp) % 96 === 0` so the stride phase matches.
 */
const beats: [after: number, peak: number][] = [
  [60, 112], [96, 60], [88, 128], [84, 74],
  [120, 88], [108, 126], [76, 48], [84, 102],
  [110, 134], [82, 54], [104, 108], [86, 78],
]
let time = 0
const jumps = beats.map(([after, peak]): Jump => {
  time += after
  const high = peak + (peak < 50 ? 14 : 8 + (134 - peak) * 0.06)
  return { top: time, half: Math.round(27 * Math.sqrt(high / 122)), high, peak }
})
const LOOP = PULSE_LOOP, REST = PULSE_REST, TOTAL = PULSE_TOTAL
const REST_IN = 10, REST_OUT = REST - 20
const REST_BREATHS = 4, BREATH_LEN = (REST_OUT - REST_IN) / REST_BREATHS
const restStarts = [LOOP, LOOP + REST, LOOP + REST * 2]

const clamp = (k: number) => Math.min(1, Math.max(0, k))
const soft = (k: number) => clamp(k) ** 2 * (3 - 2 * clamp(k))
const mix = (a: number, b: number, k: number) => a + (b - a) * k
const restLocal = (t: number) => t < LOOP || t >= TOTAL ? -1 : (t - LOOP) % REST
const resting = (t: number) => {
  const r = restLocal(t)
  return r < 0 ? 0 : r < REST_IN ? soft(r / REST_IN) : r < REST_OUT ? 1 : 1 - soft((r - REST_OUT) / (REST - REST_OUT))
}
const breath = (t: number) => {
  const r = restLocal(t)
  return r > REST_IN && r < REST_OUT ? Math.sin(((r - REST_IN) / BREATH_LEN) * Math.PI * 2) : 0
}
const speed = (t: number) => 1 - resting(t)
const way = (t: number) => Math.min(LOOP, Math.max(0, t)) * PACE
const WAY = way(LOOP)

// The ECG line repeats every `WAY` pixels (4608 px).
const hump = (x: number, half: number, high: number) => `H${x - half}C${x - half * 0.4} ${GROUND} ${x - half * 0.5} ${GROUND - high} ${x} ${GROUND - high}C${x + half * 0.5} ${GROUND - high} ${x + half * 0.4} ${GROUND} ${x + half} ${GROUND}`
const spike = (x: number, high: number) => {
  const k = mix(0.55, 1.1, high / 130)
  return `H${x - 34 * k}L${x - 22 * k} ${GROUND + 16 * k}L${x} ${GROUND - high}L${x + 22 * k} ${GROUND + 34 * k * Math.min(1, high / 100)}L${x + 34 * k} ${GROUND}`
}
const marks: [at: number, path: (x: number) => string][] = [
  ...jumps.map(({ top, peak }): (typeof marks)[number] => [way(top), (x) => spike(x, peak)]),
  ...jumps.flatMap(({ top, peak }, i): typeof marks => {
    const k = mix(0.45, 1.05, peak / 134), before = way(top) - (i ? way(jumps[i - 1]!.top) : way(jumps.at(-1)!.top) - WAY), after = (i + 1 < jumps.length ? way(jumps[i + 1]!.top) : WAY + way(jumps[0]!.top)) - way(top)
    return [...(before > 230 ? [[way(top) - 78 * k, (x) => hump(x, 30 * k, 20 * k)] as (typeof marks)[number]] : []), ...(after > 300 ? [[way(top) + 116 * k, (x) => hump(x, 46 * k, 31 * k)] as (typeof marks)[number]] : [])]
  }),
]
marks.sort(([a], [b]) => a - b)
let line = ''
for (let loop = -1; loop * WAY < WIDE + WAY - HEART; loop++) for (const [at, path] of marks) {
  const x = HEART + at + loop * WAY
  if (x > -90 && x < WIDE + WAY + 90) line += path(Math.round(x * 10) / 10)
}
line = `M-100 ${GROUND}${line}H${WIDE + WAY + 100}`

const HEARTSHAPE = 'M4 58C-34 34 -66 6 -66 -28C-66 -52 -49 -66 -31 -66C-15 -66 -4 -58 2 -44C9 -59 21 -67 37 -66C56 -65 69 -50 68 -28C67 6 38 36 4 58Z'

const STEP = 4
const times = Array.from({ length: TOTAL / STEP + 1 }, (_, i) => i * STEP)
const thin = <T>(keys: Key<T>[], numbers: (value: T) => number[], far = 1.6): Key<T>[] => {
  const all = keys.map(([, value]) => numbers(value)), keep = new Set([0, keys.length - 1])
  const look = (a: number, b: number) => {
    let worst = far, at = 0
    for (let i = a + 1; i < b; i++) for (const [n, is] of all[i]!.entries()) {
      const off = Math.abs(is - mix(all[a]![n]!, all[b]![n]!, (keys[i]![0] - keys[a]![0]) / (keys[b]![0] - keys[a]![0])))
      if (off > worst) [worst, at] = [off, i]
    }
    if (at) { keep.add(at); look(a, at); look(at, b) }
  }
  look(0, keys.length - 1)
  return keys.filter((_, i) => keep.has(i))
}
const ofPath = (d: string) => [...d.matchAll(/-?[\d.]+/g)].map(Number), ofPlace = (it: number | number[]) => [it].flat()
const jumpAt = (t: number) => t < LOOP ? jumps.find(({ top, half }) => Math.abs(t - top) < half) : undefined
const height = (t: number) => {
  const jump = jumpAt(t)
  if (jump) return jump.high * (1 - ((t - jump.top) / jump.half) ** 2)
  const near = t < LOOP ? Math.min(...jumps.map(({ top, half }) => Math.abs(t - top) - half)) : 99
  return 7 * Math.abs(Math.sin((Math.PI * (way(t) - way(jumps[0]!.top + jumps[0]!.half))) / 48)) * speed(t) * clamp(near / 6)
}
const step = (t: number, side: number) => (Math.PI * 2 * (way(t) - way(jumps[0]!.top + jumps[0]!.half))) / 96 + side * Math.PI
type Pose = [x: number, y: number, turn: number]
const between = (a: Pose, b: Pose, k: number) => a.map((it, i) => mix(it, b[i]!, soft(k))) as Pose
function foot(t: number, side: number): Pose {
  const run = (t: number): Pose => {
    const a = step(t, side), lift = Math.max(0, -Math.sin(a))
    return between([side ? -17 : 13, GROUND - HIP - 5, 0], [Math.cos(a) * 36 - 2, GROUND - HIP - 5 - lift * 24, Math.cos(a) < 0 ? 18 + lift * 34 : -12 * Math.cos(a)], speed(t))
  }
  if (t >= LOOP) return between(run(LOOP), [side ? -22 : 16, GROUND - HIP - 5, 0], resting(t))
  const jump = jumpAt(t)
  if (!jump) return run(t)
  const up = jump.top - jump.half, down = jump.top + jump.half, turn = Math.min(12, jump.half * 0.7), far = clamp(jump.half / 25)
  const inAir: Pose = side ? [-34 * far, mix(29, 20, far), 48 * far] : [34 * far, mix(29, 12, far), -24 * far]
  return t < jump.top ? between(run(up), inAir, (t - up) / turn) : between(inAir, run(down), (t - down + turn) / turn)
}
const lifted = (t: number) => (jumpAt(t) ? 0 : height(t))
const leg = (side: number, look: string) => {
  const x = side ? -15 : 15
  const at = (t: number): Point => { const [fx, fy] = foot(t, side); return [fx, fy + lifted(t)] }
  const path = times.map((t): Key<string> => {
    const [fx, fy] = at(t), bend = Math.max(0, 40 - Math.hypot(fx - x, fy + 8)) * 0.7 + 7
    return [t, `M${x} -6Q${(fx + x) / 2 + bend} ${(fy - 6) / 2 - 2} ${fx} ${fy - 4}`, ease.linear]
  })
  return [
    draw(thin(path, ofPath), { stroke: look, width: 9 }),
    group({ at: thin(times.map((t): Key => [t, at(t), ease.linear]), ofPlace), turn: thin(times.map((t): Key => [t, foot(t, side)[2], ease.linear]), ofPlace, 3) },
      draw('M-10 -9C-3 -11 3 -8 7 -4C13 -2 22 -2 22 5H-11C-14 1 -13 -6 -10 -9Z', { fill: BONE })),
  ]
}
const arm = (side: number, look: string) => {
  const from: Point = side ? [-50, 2] : [52, 2]
  type Arm = [hand: Point, elbow: Point]
  const blend = ([a, b]: Arm, [c, d]: Arm, k: number): Arm => [[mix(a[0], c[0], k), mix(a[1], c[1], k)], [mix(b[0], d[0], k), mix(b[1], d[1], k)]]
  const keys = times.map((t): Key<string> => {
    const a = Math.cos(step(t, side) + Math.PI), jump = jumpAt(t)
    let it: Arm = [[(side ? -58 : 74) + a * 22, 22 - Math.abs(a) * 16], [from[0] + (side ? -16 : 14) + a * 6, 40]]
    if (t >= LOOP) {
      const b = breath(t) * 3
      it = blend(it, side ? [[-26, 48 + b], [-62, 26 + b]] : [[34, 48 + b], [72, 24 + b]], resting(t))
    }
    if (jump && Math.abs(t - jump.top) < jump.half - 2) it = [side ? [-82, -50] : [86, -52], [from[0] * 1.6, 8]]
    return [t, `M${from}Q${it[1]} ${it[0]}`, ease.linear]
  })
  return [draw(thin(keys, ofPath, 3), { stroke: look, width: 9 })]
}
const body = thin(times.map((t): Key => [t, [HEART + resting(t) * 8, HIP - 46 - height(t) + resting(t) * 10 + breath(t) * 4], ease.linear]), ofPlace)
const feet = thin(times.map((t): Key => [t, [HEART, HIP - height(t)], ease.linear]), ofPlace)

const each = <T>(begin: T, of: (up: number, top: number, down: number, k: number) => Key<T>[], ...more: Key<T>[]): Key<T>[] => {
  const all = [[0, begin, ease.soft] as Key<T>, ...jumps.flatMap(({ top, half, high }, i) => {
    const next = jumps[i + 1]
    return of(top - half, top, top + half, Math.min(1, high / 122)).filter(([t]) => !next || t < next.top - next.half - 9)
  }), ...more].sort(([a], [b]) => a - b)
  const last = all.at(-1)!
  return last[0] < TOTAL ? [...all, [TOTAL, begin]] : all
}
const size = (x: number, y: number, k: number): Point => [100 + (x - 100) * k, 100 + (y - 100) * k]
const LEAN = 7
const lean = (to: number, k: number) => mix(LEAN, to, k)
const lub = (at: number): Key[] => [[at, [100, 100], ease.out], [at + 4, [109, 108], ease.soft], [at + 10, [100, 100], ease.out], [at + 14, [105, 105], ease.soft], [at + 21, [100, 100], 'hold' as Ease]]
const pumps = [
  ...Array.from({ length: Math.floor(LOOP / 64) }, (_, i) => i * 64 + 8),
  ...restStarts.flatMap((base) => Array.from({ length: REST_BREATHS }, (_, i) => Math.round(base + REST_IN + i * BREATH_LEN))),
]
const SMILE = 'M12 27C16 31 24 31 28 26', WOW = 'M12 25C14 36 26 36 28 25', PHEW = 'M12 28C16 27 24 27 28 27', OH = 'M15 29C15 24 25 24 25 29'
const restLean: Key<number | number[]>[] = restStarts.flatMap((base) => [
  [base, LEAN, ease.soft] as Key<number | number[]>,
  [base + REST_IN, 22, ease.soft] as Key<number | number[]>,
  ...Array.from({ length: REST_BREATHS }, (_, i): Key<number | number[]>[] => [
    [Math.round(base + REST_IN + (i + 0.5) * BREATH_LEN), 15, ease.soft],
    [Math.round(base + REST_IN + (i + 1) * BREATH_LEN), 23, ease.soft],
  ]).flat(),
  [base + REST_OUT + 8, 12, ease.soft] as Key<number | number[]>,
])
const restHeave: Key<number | number[]>[] = restStarts.flatMap((base) => [
  [base, [100, 100], ease.soft] as Key<number | number[]>,
  [base + REST_IN, [107, 92], ease.soft] as Key<number | number[]>,
  ...Array.from({ length: REST_BREATHS }, (_, i): Key<number | number[]>[] => [
    [Math.round(base + REST_IN + (i + 0.5) * BREATH_LEN), [95, 107], ease.soft],
    [Math.round(base + REST_IN + (i + 1) * BREATH_LEN), [108, 91], ease.soft],
  ]).flat(),
  [base + REST_OUT + 10, [100, 100], ease.soft] as Key<number | number[]>,
])
const restMouth: Key<string>[] = restStarts.flatMap((base) => [
  [base, SMILE, ease.soft] as Key<string>,
  [base + REST_IN, OH, ease.soft] as Key<string>,
  ...Array.from({ length: REST_BREATHS }, (_, i): Key<string>[] => [
    [Math.round(base + REST_IN + (i + 0.45) * BREATH_LEN), WOW, ease.soft],
    [Math.round(base + REST_IN + (i + 0.9) * BREATH_LEN), PHEW, ease.soft],
  ]).flat(),
  [base + REST_OUT + 10, SMILE, ease.soft] as Key<string>,
])
const restFace: Key<number | number[]>[] = restStarts.flatMap((base) => [
  [base, [0, 0], ease.soft] as Key<number | number[]>,
  [base + REST_IN, [6, 5], ease.soft] as Key<number | number[]>,
  [base + REST_OUT, [6, 5], ease.soft] as Key<number | number[]>,
])
const restEyes: Key<number | number[]>[] = restStarts.flatMap((base) => [
  [base, [0, 0], ease.soft] as Key<number | number[]>,
  [base + REST_IN, [1, 3], ease.soft] as Key<number | number[]>,
  [base + REST_OUT, [1, 3], ease.soft] as Key<number | number[]>,
])
const sweats = [2, 5, 8, 10].flatMap((jump) => [0, 1, 2].map((i) => [jumps[jump]!.top - jumps[jump]!.half + 2 + i * 4, i] as const))
const restSweats = restStarts.flatMap((base) => Array.from({ length: REST_BREATHS }, (_, i) => [Math.round(base + REST_IN + i * BREATH_LEN + 6), i % 2] as const))

// Order the line holds to match `PULSE_STOPS`: `LOOP..LOOP+REST` holds checkpoint 1152 (`-WAY`), then 384, then 768.
const lineRestKeys: Key[] = [...PULSE_STOPS]
  .sort((a, b) => a.rest[0] - b.rest[0])
  .map(({ at, rest: [from] }) => [from, [-way(at), 0], 'hold'] as Key)

export const pulse = scene('pulse', [WIDE, 384], TOTAL, [
  layer('line', { at: [[0, [0, 0], ease.linear], ...lineRestKeys, [TOTAL, lineRestKeys.at(-1)![1]]] }, draw(line, { stroke: RED, width: 3 })),
  layer('back leg', { at: feet }, ...leg(1, DARK)),
  layer('front leg', { at: feet }, ...leg(0, RED)),
  layer('body', {
    at: body,
    turn: each<number | number[]>(LEAN, (up, top, down, k) => [[up - 5, lean(9, k), ease.soft], [up + 8 * k, lean(-9, k), ease.soft], [top + 6 * k, lean(2, k), ease.soft], [down, lean(13, k), ease.out], [down + 9, lean(5, k), ease.soft]], ...restLean),
  }),
  layer('back arm', { in: 'body' }, ...arm(1, DARK)),
  layer('squash', {
    in: 'body', pivot: [0, 56], at: [0, 56],
    size: each<number | number[]>([100, 100], (up, top, down, k) => [[up - 9, [100, 100], ease.soft], [up - 2, size(112, 86, k), ease.out], [up + 6, size(90, 113, k), ease.soft], [top, size(101, 99, k), ease.soft], [down - 5, size(94, 108, k), ease.linear], [down + 3, size(116, 82, k), ease.out], ...(k < 0.8 ? [] : [[down + 11, [95, 106], ease.soft] as Key]), [down + 18, [100, 100], ease.soft]] as Key[], ...restHeave),
  }),
  layer('heart', { in: 'squash', size: [...pumps.flatMap(lub), [TOTAL, [100, 100]]] },
    draw('M-24 -58C-24 -72 -28 -82 -36 -90', { stroke: DARK, width: 15, cap: 'butt' }),
    draw('M16 -56C16 -74 24 -84 38 -88', { stroke: RED, width: 17, cap: 'butt' }),
    draw(HEARTSHAPE, { fill: RED }),
    draw(hatch(HEARTSHAPE, { light: [-20, -13], only: ([, y]) => y > -26 }), { stroke: DARK, width: 3 }),
    draw('M-65 -36C-40 -26 40 -26 67.5 -36C69 -30 68.5 -22 66 -14C40 -5 -38 -5 -62.5 -14C-66 -22 -66.5 -30 -65 -36Z', { fill: BONE }),
    draw('M-60 -23C-34 -14 38 -14 63 -23', { stroke: RED, width: 3 })),
  layer('face', {
    in: 'heart',
    at: each<number | number[]>([0, 0], (up, _, down, k) => [[up - 4, [3 * k, 5 * k], ease.soft], [up + 10 * k, [5 * k, -4 * k], ease.soft], [down - 6 * k, [4 * k, 6 * k], ease.soft]], ...restFace),
  },
    draw(circle(8.5, 4, 6, 10.5), { fill: BONE }), draw(circle(8.5, 33, 6, 10.5), { fill: BONE }),
    group({ at: [[0, [0, 0], 'hold'], ...restEyes, [TOTAL, [0, 0]]] }, draw(circle(4.5, 7, 7, 5.5), { fill: INK }), draw(circle(4.5, 36, 7, 5.5), { fill: INK })),
    draw(each<string>(SMILE, (up, _, down, k) => [[up, SMILE, ease.out], [up + 8 * k, WOW, ease.soft], [down, WOW, ease.out], [down + 8, k < 0.8 ? SMILE : PHEW, ease.soft]], ...restMouth), { stroke: INK, width: 3 })),
  layer('front arm', { in: 'body' }, ...arm(0, RED)),
  ...sweats.map(([t, i]) => layer(`sweat ${t}`, {
    from: t, to: t + 32,
    at: { x: [[t, HEART - 50 - i * 8, ease.linear], [t + 32, HEART - 128 - i * 26]], y: [[t, 164 - i * 14, ease.rise], [t + 12, 134 - i * 16, ease.fall], [t + 32, 202 - i * 6]] },
    turn: [[t, 70, ease.linear], [t + 32, 10]], size: [[t, 40, ease.out], [t + 6, 100, ease.linear], [t + 24, 90, ease.in], [t + 32, 0]],
  }, draw(smooth([[0, -11], [5, 1], [0, 7], [-5, 1]], true), { fill: BONE }))),
  ...restSweats.map(([t, side]) => layer(`pant sweat ${t}`, {
    from: t, to: t + 28,
    at: { x: [[t, HEART + 44 + side * 14, ease.linear], [t + 28, HEART + 58 + side * 18]], y: [[t, 208, ease.rise], [t + 8, 198, ease.fall], [t + 28, 304]] },
    turn: [[t, -18, ease.linear], [t + 28, 0]], size: [[t, 35, ease.out], [t + 6, 95, ease.linear], [t + 22, 85, ease.in], [t + 28, 0]],
  }, draw(smooth([[0, -11], [5, 1], [0, 7], [-5, 1]], true), { fill: BONE }))),
])
