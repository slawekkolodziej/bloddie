/** A heart goes for a run along its own cardiogram, and has to jump over every beat. */
import { BONE, circle, DARK, draw, ease, group, hatch, INK, type Key, layer, type Point, RED, scene, smooth } from './lottie.ts'

/** As wide as large windows are: a picture that has to grow to fill one loses its top, and with it the heart in the air. */
const WIDE = 3840
const GROUND = 326, HEART = 1214, BEAT = 480, LOOP = 120
/** When it leaves the ground, is highest, and is back. The peak passes below at the middle one. */
const [UP, TOP, DOWN] = [33, 60, 87]
const HIGH = 122

// The line is as wide as the picture and one beat more, so that it can move by one beat and be the same again.
const beat = (x: number) => `H${x + 96}C${x + 108} ${GROUND} ${x + 112} ${GROUND - 20} ${x + 128} ${GROUND - 20}C${x + 144} ${GROUND - 20} ${x + 148} ${GROUND} ${x + 160} ${GROUND}H${x + 190}L${x + 202} ${GROUND + 16}L${x + 224} ${GROUND - 112}L${x + 246} ${GROUND + 34}L${x + 258} ${GROUND}H${x + 292}C${x + 310} ${GROUND} ${x + 316} ${GROUND - 30} ${x + 338} ${GROUND - 30}C${x + 360} ${GROUND - 30} ${x + 366} ${GROUND} ${x + 384} ${GROUND}`
const first = HEART + BEAT / 2 - 224 - BEAT * 3
const line = `M${first} ${GROUND}` + Array.from({ length: Math.ceil((WIDE - first) / BEAT) + 1 }, (_, i) => beat(first + i * BEAT)).join('')

const HEARTSHAPE = 'M4 58C-34 34 -66 6 -66 -28C-66 -52 -49 -66 -31 -66C-15 -66 -4 -58 2 -44C9 -59 21 -67 37 -66C56 -65 69 -50 68 -28C67 6 38 36 4 58Z'

/** How high it is above the ground. */
const height = (t: number) => {
  if (t >= UP && t <= DOWN) return HIGH * (1 - ((t - TOP) / (TOP - UP)) ** 2)
  // Each step is a little hop.
  return 7 * Math.abs(Math.sin((Math.PI * (t < UP ? t + LOOP - DOWN : t - DOWN)) / 12))
}
const STEP = 3
const times = Array.from({ length: LOOP / STEP + 1 }, (_, i) => i * STEP)
const HIP = 290
/** Where a foot is, about the hip, and how it is turned. `side` is 0 or 1. */
function foot(t: number, side: number): [Point, number] {
  const run = (t: number): [Point, number] => {
    const a = (Math.PI * 2 * (t - DOWN + 240)) / 24 + side * Math.PI
    const lift = Math.max(0, -Math.sin(a))
    return [[Math.cos(a) * 36 - 2, GROUND - HIP - 5 - lift * 24], Math.cos(a) < 0 ? 18 + lift * 34 : -12 * Math.cos(a)]
  }
  const inAir: [Point, number] = side ? [[-34, 20], 48] : [[34, 12], -24]
  const landing = run(DOWN), leaving = run(UP)
  const mix = (a: [Point, number], b: [Point, number], k: number): [Point, number] => [[a[0][0] + (b[0][0] - a[0][0]) * k, a[0][1] + (b[0][1] - a[0][1]) * k], a[1] + (b[1] - a[1]) * k]
  const s = (k: number) => k * k * (3 - 2 * k)
  if (t < UP || t > DOWN) return run(t)
  if (t < UP + 12) return mix(leaving, inAir, s((t - UP) / 12))
  if (t > DOWN - 12) return mix(inAir, landing, s((t - DOWN + 12) / 12))
  return inAir
}
/** The feet stand on the ground while the body bobs. */
const lifted = (t: number) => (t > UP && t < DOWN ? 0 : height(t))
const leg = (side: number, look: string) => {
  const x = side ? -15 : 15
  const at = (t: number): Point => { const [[fx, fy]] = foot(t % LOOP, side); return [fx, fy + lifted(t % LOOP)] }
  const path = times.map((t): Key<string> => {
    const [fx, fy] = at(t), bend = Math.max(0, 40 - Math.hypot(fx - x, fy + 8)) * 0.7 + 7
    return [t, `M${x} -6Q${(fx + x) / 2 + bend} ${(fy - 6) / 2 - 2} ${fx} ${fy - 4}`, ease.linear]
  })
  return [
    draw(path, { stroke: look, width: 9 }),
    group({ at: times.map((t): Key => [t, at(t), ease.linear]), turn: times.map((t): Key => [t, foot(t % LOOP, side)[1], ease.linear]) },
      draw('M-10 -9C-3 -11 3 -8 7 -4C13 -2 22 -2 22 5H-11C-14 1 -13 -6 -10 -9Z', { fill: BONE })),
  ]
}
const arm = (side: number, look: string) => {
  const keys = times.map((t): Key<string> => {
    const air = t > UP + 3 && t < DOWN - 3, a = Math.cos((Math.PI * 2 * (t - DOWN + 240)) / 24 + side * Math.PI + Math.PI)
    const hand: Point = air ? (side ? [-82, -50] : [86, -52]) : [(side ? -58 : 74) + a * 22, 22 - Math.abs(a) * 16]
    const from: Point = side ? [-50, 2] : [52, 2]
    const elbow: Point = air ? [from[0] * 1.6, 8] : [from[0] + (side ? -16 : 14) + a * 6, 40]
    return [t, `M${from}Q${elbow} ${hand}`, ease.linear]
  })
  return [draw(keys, { stroke: look, width: 9 })]
}
const body: Key[] = times.map((t): Key => [t, [HEART, HIP - 46 - height(t % LOOP)], ease.linear])
const feet: Key[] = times.map((t): Key => [t, [HEART, HIP - height(t % LOOP)], ease.linear])
const lub = (at: number): Key[] => [[at, [100, 100], ease.out], [at + 4, [109, 108], ease.soft], [at + 10, [100, 100], ease.out], [at + 14, [105, 105], ease.soft], [at + 21, [100, 100]]]

export const pulse = scene('pulse', [WIDE, 384], LOOP, [
  layer('line', { at: [[0, [0, 0], ease.linear], [LOOP, [-BEAT, 0]]] }, draw(line, { stroke: RED, width: 3 })),
  layer('back leg', { at: feet }, ...leg(1, DARK)),
  layer('front leg', { at: feet }, ...leg(0, RED)),
  layer('body', { at: body, turn: [[0, 7, ease.soft], [UP - 5, 9, ease.soft], [UP + 8, -9, ease.soft], [TOP + 6, 2, ease.soft], [DOWN, 13, ease.out], [DOWN + 12, 5, ease.soft], [LOOP, 7]] }),
  layer('back arm', { in: 'body' }, ...arm(1, DARK)),
  layer('squash', {
    in: 'body', pivot: [0, 56], at: [0, 56],
    size: [[0, [100, 100], ease.soft], [UP - 9, [100, 100], ease.soft], [UP - 2, [112, 86], ease.out], [UP + 6, [90, 113], ease.soft], [TOP, [101, 99], ease.soft], [DOWN - 5, [94, 108], ease.linear], [DOWN + 3, [116, 82], ease.out], [DOWN + 13, [95, 106], ease.soft], [DOWN + 22, [100, 100]]],
  }),
  layer('heart', { in: 'squash', size: [...lub(0), ...lub(60), [LOOP, [100, 100]]] },
    draw('M-24 -58C-24 -72 -28 -82 -36 -90', { stroke: DARK, width: 15, cap: 'butt' }),
    draw('M16 -56C16 -74 24 -84 38 -88', { stroke: RED, width: 17, cap: 'butt' }),
    draw(HEARTSHAPE, { fill: RED }),
    draw(hatch(HEARTSHAPE, { light: [-20, -13], only: ([, y]) => y > -26 }), { stroke: DARK, width: 3 }),
    // A sweatband.
    draw('M-65 -36C-40 -26 40 -26 67.5 -36C69 -30 68.5 -22 66 -14C40 -5 -38 -5 -62.5 -14C-66 -22 -66.5 -30 -65 -36Z', { fill: BONE }),
    draw('M-60 -23C-34 -14 38 -14 63 -23', { stroke: RED, width: 3 })),
  layer('face', { in: 'heart', at: [[0, [0, 0], ease.soft], [UP - 4, [3, 5], ease.soft], [UP + 10, [5, -4], ease.soft], [DOWN - 6, [4, 6], ease.soft], [DOWN + 14, [0, 0]]] },
    draw(circle(8.5, 4, 6, 10.5), { fill: BONE }), draw(circle(8.5, 33, 6, 10.5), { fill: BONE }),
    draw(circle(4.5, 7, 7, 5.5), { fill: INK }), draw(circle(4.5, 36, 7, 5.5), { fill: INK }),
    draw([[0, 'M12 27C16 31 24 31 28 26', ease.soft], [UP, 'M12 27C16 31 24 31 28 26', ease.out], [UP + 8, 'M12 25C14 36 26 36 28 25', ease.soft], [DOWN, 'M12 25C14 36 26 36 28 25', ease.out], [DOWN + 8, 'M12 28C16 27 24 27 28 27', ease.soft], [LOOP, 'M12 27C16 31 24 31 28 26']], { stroke: INK, width: 3 })),
  layer('front arm', { in: 'body' }, ...arm(0, RED)),
  // It is not that fit.
  ...[0, 1, 2].map((i) => layer(`sweat ${i}`, {
    from: UP + 2 + i * 4, to: UP + 34 + i * 4,
    at: { x: [[UP + 2 + i * 4, HEART - 50 - i * 8, ease.linear], [UP + 34 + i * 4, HEART - 128 - i * 26]], y: [[UP + 2 + i * 4, 164 - i * 14, ease.rise], [UP + 14 + i * 4, 134 - i * 16, ease.fall], [UP + 34 + i * 4, 202 - i * 6]] },
    turn: [[UP + 2 + i * 4, 70, ease.linear], [UP + 34 + i * 4, 10]], size: [[UP + 2 + i * 4, 40, ease.out], [UP + 8 + i * 4, 100, ease.linear], [UP + 26 + i * 4, 90, ease.in], [UP + 34 + i * 4, 0]],
  }, draw(smooth([[0, -11], [5, 1], [0, 7], [-5, 1]], true), { fill: BONE }))),
])
