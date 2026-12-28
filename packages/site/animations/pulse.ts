/**
 * A heart goes for a run along its own cardiogram, and has to jump over every beat. No two of them are alike, and the way is so long that nobody
 * sees where it begins again. Once the line is flat: then the heart stands still, too, and looks for the next beat.
 */
import { BONE, circle, DARK, draw, type Ease, ease, group, hatch, INK, type Key, layer, type Point, RED, scene, smooth } from './lottie.ts'

/** As wide as large windows are: a picture that has to grow to fill one loses its top, and with it the heart in the air. */
const WIDE = 3840
const GROUND = 326, HEART = 1214, HIP = 290
/** How far it runs in a frame. */
const PACE = 4

/** A jump: when it is highest, how long before and after that it is on the ground, how high that is, and the peak below. */
interface Jump { top: number; half: number; high: number; peak: number }
/** The peaks, and how many frames after the one before. */
const beats: [after: number, peak: number][] = [[60, 112], [112, 60], [88, 128], [124, 34], [74, 92], [70, 118], [140, 76], [96, 134], [84, 48], [72, 104], [262, 134], [118, 66], [90, 96], [74, 122]]
let time = 0
const jumps = beats.map(([after, peak]): Jump => {
  time += after
  // Whoever jumps higher is in the air for longer.
  const high = peak + (peak < 50 ? 14 : 8 + (134 - peak) * 0.06)
  return { top: time, half: Math.round(27 * Math.sqrt(high / 122)), high, peak }
})
const LOOP = Math.ceil((time + 62) / 6) * 6
/** Before this one the line is flat. The heart slows down, stands from the second to the third of these, and goes on. */
const LATE = 10
const RUNS = jumps[LATE]!.top - 44, STARTS = RUNS - 18, STANDS = STARTS - 82, SLOWER = STANDS - 30

const clamp = (k: number) => Math.min(1, Math.max(0, k))
const soft = (k: number) => clamp(k) ** 2 * (3 - 2 * clamp(k))
const mix = (a: number, b: number, k: number) => a + (b - a) * k
/** How fast it runs, from 0 to 1. */
const speed = (t: number) => t < STANDS ? 1 - soft((t - SLOWER) / (STANDS - SLOWER)) : soft((t - STARTS) / (RUNS - STARTS))
const ways = [0]
for (let t = 0; t < LOOP; t++) ways.push(ways[t]! + PACE * (speed(t) + speed(t + 1)) / 2)
/** How far it has come. */
const way = (t: number) => ways[t]!
const WAY = way(LOOP)

// The line. It is one loop longer than the picture, so that it can move by that and be the same again.
const hump = (x: number, half: number, high: number) => `H${x - half}C${x - half * 0.4} ${GROUND} ${x - half * 0.5} ${GROUND - high} ${x} ${GROUND - high}C${x + half * 0.5} ${GROUND - high} ${x + half * 0.4} ${GROUND} ${x + half} ${GROUND}`
const spike = (x: number, high: number) => {
  const k = mix(0.55, 1.1, high / 130)
  return `H${x - 34 * k}L${x - 22 * k} ${GROUND + 16 * k}L${x} ${GROUND - high}L${x + 22 * k} ${GROUND + 34 * k * Math.min(1, high / 100)}L${x + 34 * k} ${GROUND}`
}
const marks: [at: number, path: (x: number) => string][] = [
  ...jumps.map(({ top, peak }): (typeof marks)[number] => [way(top), (x) => spike(x, peak)]),
  // What is before and after a beat, where there is room for it.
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
const times = Array.from({ length: LOOP / STEP + 1 }, (_, i) => i * STEP)
/** Only those keys that are not where a straight way between others leads anyway, to `far` pixels or degrees. */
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
const jumpAt = (t: number) => jumps.find(({ top, half }) => Math.abs(t - top) < half)
/** How high it is above the ground. */
const height = (t: number) => {
  const jump = jumpAt(t)
  if (jump) return jump.high * (1 - ((t - jump.top) / jump.half) ** 2)
  // Each step is a little hop, but it leaves and lands on the ground.
  const near = Math.min(...jumps.map(({ top, half }) => Math.abs(t - top) - half))
  return 7 * Math.abs(Math.sin((Math.PI * (way(t) - way(jumps[0]!.top + jumps[0]!.half))) / 48)) * speed(t) * clamp(near / 6)
}
/** Where its legs and arms are in a step. */
const step = (t: number, side: number) => (Math.PI * 2 * (way(t) - way(jumps[0]!.top + jumps[0]!.half))) / 96 + side * Math.PI
type Pose = [x: number, y: number, turn: number]
const between = (a: Pose, b: Pose, k: number) => a.map((it, i) => mix(it, b[i]!, soft(k))) as Pose
/** Where a foot is, about the hip, and how it is turned. `side` is 0 or 1. */
function foot(t: number, side: number): Pose {
  const run = (t: number): Pose => {
    const a = step(t, side), lift = Math.max(0, -Math.sin(a))
    return between([side ? -17 : 13, GROUND - HIP - 5, 0], [Math.cos(a) * 36 - 2, GROUND - HIP - 5 - lift * 24, Math.cos(a) < 0 ? 18 + lift * 34 : -12 * Math.cos(a)], speed(t))
  }
  const jump = jumpAt(t)
  if (!jump) return run(t)
  const up = jump.top - jump.half, down = jump.top + jump.half, turn = Math.min(12, jump.half * 0.7), far = clamp(jump.half / 25)
  const inAir: Pose = side ? [-34 * far, mix(29, 20, far), 48 * far] : [34 * far, mix(29, 12, far), -24 * far]
  return t < jump.top ? between(run(up), inAir, (t - up) / turn) : between(inAir, run(down), (t - down + turn) / turn)
}
/** The feet stand on the ground while the body bobs. */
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
    // While it stands, one arm hangs down, and the other hand keeps the light off its eyes.
    it = blend(side ? [[-60, 46], [-72, 22]] : [[50, -34], [98, -6]], it, soft((speed(t) - 0.1) / 0.8))
    if (jump && Math.abs(t - jump.top) < jump.half - 2) it = [side ? [-82, -50] : [86, -52], [from[0] * 1.6, 8]]
    return [t, `M${from}Q${it[1]} ${it[0]}`, ease.linear]
  })
  return [draw(thin(keys, ofPath, 3), { stroke: look, width: 9 })]
}
const body = thin(times.map((t): Key => [t, [HEART, HIP - 46 - height(t)], ease.linear]), ofPlace)
const feet = thin(times.map((t): Key => [t, [HEART, HIP - height(t)], ease.linear]), ofPlace)

/** The same for each jump, with `k` of how large it is, and what else happens, in the order of time. */
const each = <T>(begin: T, of: (up: number, top: number, down: number, k: number) => Key<T>[], ...more: Key<T>[]): Key<T>[] => {
  const all = [[0, begin, ease.soft] as Key<T>, ...jumps.flatMap(({ top, half, high }, i) => {
    // The next one may begin before it has recovered.
    const next = jumps[i + 1]
    return of(top - half, top, top + half, Math.min(1, high / 122)).filter(([t]) => !next || t < next.top - next.half - 9)
  }), ...more].sort(([a], [b]) => a - b)
  const last = all.at(-1)!
  return last[0] < LOOP ? [...all, [LOOP, begin]] : all
}
const size = (x: number, y: number, k: number): Point => [100 + (x - 100) * k, 100 + (y - 100) * k]
const LEAN = 7
const lean = (to: number, k: number) => mix(LEAN, to, k)
const lub = (at: number): Key[] => [[at, [100, 100], ease.out], [at + 4, [109, 108], ease.soft], [at + 10, [100, 100], ease.out], [at + 14, [105, 105], ease.soft], [at + 21, [100, 100], 'hold' as Ease]]
/** Nothing beats while the line is flat. */
const pumps = Array.from({ length: Math.floor(LOOP / 60) }, (_, i) => i * 60).filter((t) => t < SLOWER || t >= RUNS)
const SMILE = 'M12 27C16 31 24 31 28 26', WOW = 'M12 25C14 36 26 36 28 25', PHEW = 'M12 28C16 27 24 27 28 27', OH = 'M15 29C15 24 25 24 25 29'
const sweats = [2, 5, 7, LATE, 13].flatMap((jump) => [0, 1, 2].map((i) => [jumps[jump]!.top - jumps[jump]!.half + 2 + i * 4, i] as const))

export const pulse = scene('pulse', [WIDE, 384], LOOP, [
  layer('line', { at: [[0, [0, 0], ease.linear], ...Array.from({ length: (RUNS - SLOWER) / 5 + 1 }, (_, i) => SLOWER + i * 5).filter((t) => t <= STANDS || t >= STARTS - 2).map((t): Key => [t, [-way(t), 0], ease.linear]), [LOOP, [-WAY, 0]]] }, draw(line, { stroke: RED, width: 3 })),
  layer('back leg', { at: feet }, ...leg(1, DARK)),
  layer('front leg', { at: feet }, ...leg(0, RED)),
  layer('body', {
    at: body,
    turn: each<number | number[]>(LEAN, (up, top, down, k) => [[up - 5, lean(9, k), ease.soft], [up + 8 * k, lean(-9, k), ease.soft], [top + 6 * k, lean(2, k), ease.soft], [down, lean(13, k), ease.out], [down + 9, lean(5, k), ease.soft]],
      [SLOWER, LEAN, ease.soft], [STANDS - 8, -8, ease.soft], [STANDS + 8, 0, ease.soft], [STARTS - 14, 0, ease.soft], [STARTS - 4, -7, ease.soft], [RUNS - 3, 12, ease.soft]),
  }),
  layer('back arm', { in: 'body' }, ...arm(1, DARK)),
  layer('squash', {
    in: 'body', pivot: [0, 56], at: [0, 56],
    size: each<number | number[]>([100, 100], (up, top, down, k) => [[up - 9, [100, 100], ease.soft], [up - 2, size(112, 86, k), ease.out], [up + 6, size(90, 113, k), ease.soft], [top, size(101, 99, k), ease.soft], [down - 5, size(94, 108, k), ease.linear], [down + 3, size(116, 82, k), ease.out], ...(k < 0.8 ? [] : [[down + 11, [95, 106], ease.soft] as Key]), [down + 18, [100, 100], ease.soft]] as Key[],
      // It sees what is coming.
      [STARTS - 16, [100, 100], ease.out], [STARTS - 10, [92, 111], ease.soft], [STARTS + 4, [100, 100], ease.soft]),
  }),
  layer('heart', { in: 'squash', size: [...pumps.flatMap(lub), [LOOP, [100, 100]]] },
    draw('M-24 -58C-24 -72 -28 -82 -36 -90', { stroke: DARK, width: 15, cap: 'butt' }),
    draw('M16 -56C16 -74 24 -84 38 -88', { stroke: RED, width: 17, cap: 'butt' }),
    draw(HEARTSHAPE, { fill: RED }),
    draw(hatch(HEARTSHAPE, { light: [-20, -13], only: ([, y]) => y > -26 }), { stroke: DARK, width: 3 }),
    // A sweatband.
    draw('M-65 -36C-40 -26 40 -26 67.5 -36C69 -30 68.5 -22 66 -14C40 -5 -38 -5 -62.5 -14C-66 -22 -66.5 -30 -65 -36Z', { fill: BONE }),
    draw('M-60 -23C-34 -14 38 -14 63 -23', { stroke: RED, width: 3 })),
  layer('face', {
    in: 'heart',
    at: each<number | number[]>([0, 0], (up, _, down, k) => [[up - 4, [3 * k, 5 * k], ease.soft], [up + 10 * k, [5 * k, -4 * k], ease.soft], [down - 6 * k, [4 * k, 6 * k], ease.soft]],
      // Nothing behind it, nothing up there, and then that.
      [STANDS - 6, [0, 0], ease.soft], [STANDS + 6, [-30, 0], ease.soft], [STANDS + 28, [-30, 0], ease.soft], [STANDS + 38, [6, -4], ease.soft], [STARTS + 2, [8, -2], ease.soft]),
  },
    draw(circle(8.5, 4, 6, 10.5), { fill: BONE }), draw(circle(8.5, 33, 6, 10.5), { fill: BONE }),
    group({ at: [[0, [0, 0], 'hold'], [STANDS - 6, [0, 0], ease.soft], [STANDS + 4, [-7, 0], ease.soft], [STANDS + 28, [-7, 0], ease.soft], [STANDS + 36, [1, 0], ease.soft], [RUNS, [0, 0]]] }, draw(circle(4.5, 7, 7, 5.5), { fill: INK }), draw(circle(4.5, 36, 7, 5.5), { fill: INK })),
    draw(each<string>(SMILE, (up, _, down, k) => [[up, SMILE, ease.out], [up + 8 * k, WOW, ease.soft], [down, WOW, ease.out], [down + 8, k < 0.8 ? SMILE : PHEW, ease.soft]],
      [STANDS - 8, SMILE, ease.soft], [STANDS + 4, PHEW, ease.soft], [STARTS - 18, PHEW, ease.out], [STARTS - 10, OH, ease.soft], [RUNS - 4, OH, ease.soft]), { stroke: INK, width: 3 })),
  layer('front arm', { in: 'body' }, ...arm(0, RED)),
  // It is not that fit.
  ...sweats.map(([t, i]) => layer(`sweat ${t}`, {
    from: t, to: t + 32,
    at: { x: [[t, HEART - 50 - i * 8, ease.linear], [t + 32, HEART - 128 - i * 26]], y: [[t, 164 - i * 14, ease.rise], [t + 12, 134 - i * 16, ease.fall], [t + 32, 202 - i * 6]] },
    turn: [[t, 70, ease.linear], [t + 32, 10]], size: [[t, 40, ease.out], [t + 6, 100, ease.linear], [t + 24, 90, ease.in], [t + 32, 0]],
  }, draw(smooth([[0, -11], [5, 1], [0, 7], [-5, 1]], true), { fill: BONE }))),
])
