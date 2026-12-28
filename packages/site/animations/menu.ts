/** The menu on phones: blood runs down from the top of the screen, and drips on. What one can choose lies on it. Played backwards, it closes. */
import { drop } from './bloddie.ts'
import { MENU_OPEN as OPEN, MENU_END as END } from './menu-times.ts'
import { BONE, circle, DARK, draw, ease, type Key, layer, type Point, RED, scene } from './lottie.ts'

const [W, H] = [390, 580]
/** So far down it is closed in the end. */
const SHEET = 236
/** Where one runs, half of its width, how much longer it is than it has to be, and how much later it is than the first one. */
type Run = [x: number, half: number, more: number, late: number]
const near: Run[] = [[6, 18, 34, 4], [60, 12, 6, 7], [112, 22, 96, 0], [167, 13, 28, 6], [219, 17, 64, 2], [269, 11, 8, 7], [320, 22, 118, 1], [379, 17, 46, 4]]
/** Behind them, where there is room. */
const far: Run[] = [[33, 13, 66, 3], [86, 12, 82, 6], [141, 11, 46, 2], [193, 13, 74, 5], [245, 12, 88, 1], [294, 12, 42, 6], [350, 13, 96, 3]]

/** Straight from one of these to the next. */
const along = (keys: Point[]) => (t: number) => {
  const i = keys.findIndex(([at]) => at > t)
  if (i < 1) return keys[i < 0 ? keys.length - 1 : 0]![1]
  const [a, from] = keys[i - 1]!, [b, to] = keys[i]!
  return from + ((to - from) * (t - a)) / (b - a)
}
/** It falls, goes a little too far, and comes back. */
const sheet = along([[0, -66], [4, -40], [8, -4], [12, 44], [16, 100], [20, 156], [25, 208], [30, 238], [35, 246], [41, 238], [48, 235], [OPEN, SHEET]])
/** How much of its own length one has: it runs ahead, and the rest catches up. */
const reach = along([[0, 0], [6, 0.35], [14, 1.35], [20, 1.55], [27, 1.3], [34, 0.94], [40, 0.9], [46, 1.05], [52, 1]])
/** While it is open, each of these gets heavy, lets a drop go, and jumps back. */
const falls: [run: number, at: number][] = [[6, 74], [2, 150], [4, 206]]
const heavy = (t: number, n: number) => falls.reduce((sum, [run, at]) => sum + (run === n ? along([[at - 54, 0], [at - 24, 7], [at, 24], [at + 5, -7], [at + 11, 5], [at + 18, 0]])(t) : 0), 0)

const ARCH = 0.7, BULB = 2.1
const tipOf = (t: number, [, half, more, late]: Run, lag: number) => sheet(t - lag) + 11 + half * BULB + more * reach(t - late)
function front(t: number, runs: Run[], lag = 0) {
  const high = sheet(t - lag)
  let d = `M-60 -90H-40V${high}`
  runs.forEach((run, i) => {
    const [x, r] = run, tip = tipOf(t, run, lag) + (lag ? 0 : heavy(t, i)), neck = r * 0.8, next = runs[i + 1]
    if (!i) d += `L${x - neck} ${high}`
    // A neck, a round end, and up again.
    d += `L${x - neck} ${tip - r * BULB}C${x - neck} ${tip - r * 1.6} ${x - r} ${tip - r * 1.5} ${x - r} ${tip - r}C${x - r} ${tip - r * 0.45} ${x - r * 0.55} ${tip} ${x} ${tip}C${x + r * 0.55} ${tip} ${x + r} ${tip - r * 0.45} ${x + r} ${tip - r}C${x + r} ${tip - r * 1.5} ${x + neck} ${tip - r * 1.6} ${x + neck} ${tip - r * BULB}`
    if (!next) return void (d += `L${x + neck} ${high}`)
    const a = x + neck, b = next[0] - next[1] * 0.8, middle = (a + b) / 2, foot = high + (b - a) * ARCH, k = (b - a) * 0.24
    d += `L${a} ${foot}C${a} ${high + (b - a) * 0.2} ${middle - k} ${high} ${middle} ${high}C${middle + k} ${high} ${b} ${high + (b - a) * 0.2} ${b} ${foot}`
  })
  return `${d}L${W + 40} ${high}V-90H-60Z`
}
const opens = [0, 4, 8, 12, 16, 20, 25, 30, 35, 41, 48, OPEN], drips = falls.flatMap(([, at]) => [at - 54, at - 24, at, at + 5, at + 11, at + 18])
const times = [...new Set([...opens, ...drips, END])].sort((a, b) => a - b)
const moves = (what: (t: number) => string, when = times) => when.map((t): Key<string> => [t, what(t), ease.linear])

export const menu = scene('menu', [W, H], END + 1, [
  layer('far', {}, draw(moves((t) => front(t, far, 3), opens), { fill: DARK })),
  ...falls.map(([n, at], i) => {
    const run = near[n]!, r = run[1] * 0.42, from = tipOf(at, run, 0) + 16
    return layer(`drop ${i}`, { from: at, to: at + 34, at: [[at, [run[0], from], ease.rise], [at + 34, [run[0], from + 190]]].map(([t, v, by]) => [t, v, by && ease.fall] as Key), size: [[at, [86, 128], ease.linear], [at + 7, [100, 100], ease.linear], [at + 24, [94, 108], ease.in], [at + 34, 0]] }, draw(drop(r), { fill: RED }))
  }),
  layer('near', {}, draw(moves((t) => front(t, near)), { fill: RED })),
  // They shine on the left, where the light in this place comes from.
  ...near.map((run, i) => [run, i] as const).filter(([[, half]]) => half > 12).map(([run, i]) => {
    const [x, r] = run
    return layer(`shine ${i}`, { at: times.map((t): Key => [t, [x - r * 0.5, tipOf(t, run, 0) + heavy(t, i) - r * 1.05], ease.linear]) },
      draw(`M0 0C${-r * 0.06} ${-r * 0.3} ${r * 0.06} ${-r * 0.62} ${r * 0.16} ${-r * 0.85}`, { stroke: BONE, width: r * 0.26 }), draw(circle(r * 0.13, r * 0.12, r * 0.42), { fill: BONE }))
  }),
])
