/**
 * Finds what the worker can keep up with: when one frame of everything takes too much of a display refresh, the most
 * expensive animations give something up, step by step. First what is beyond 60 frames a second. Then sharpness. If
 * that is not enough they are sharp again, but draw on every 2nd refresh only, taking turns, and so on.
 */
export interface Paced {
  /** Milliseconds one frame costs: rather one of the dear ones than the average. */
  cost: number
  /** What those since the last look at it took. */
  costs: number[]
  /** Draw on one of this many refreshes. */
  every: number
  phase: number
  /** How much smaller than it should be it is drawn, on each side, and how many times it may be made smaller. */
  scale: number
  steps: number
  /** How many steps it has given up. */
  level: number
  /** Its level before the last try to give up less, and what a frame cost there. */
  known: [level: number, cost: number]
  /** So many times in a row it should have been drawn smaller. */
  strain: number
  /** How often it has to be found cheap enough before it draws more often, and how often that still is. */
  patience: number
  rest: number
}

/** Nothing is slowed down any more once it is on screen for longer than this: some 15 frames a second. It still gets smaller. */
const SLOWEST_MS = 60
/**
 * What is left of the cost of a frame when there are more of them. Processors slow down when they have little to do:
 * on an iPhone, frames that take 6 ms at 60 per second take 8 to 11 at 30.
 */
const LESS = 0.7
/** Times that make about half a minute. */
const PATIENT = 64
/**
 * One step smaller: what is left of each side, and of the cost, measured on 14 files with dear frames. After two it is
 * 0.7 of each side, where few see a difference but in fine text; at 0.5 everybody does.
 */
export const SMALLER = 0.8366
const CHEAPER = 0.74
/** Trying costs two dear frames and shows, so it is done less often than for the rhythm. */
const RELUCTANT = 4
/** So many times too much in a row, 1 to 2 seconds, before anything gets less sharp. */
const SUSTAINED = 2
/** `strain` of whoever has just taken a step back. If that was too early, it does not take long to say so. */
const TRIED = 9
/** A cost after one more frame. It falls slowly, and a single dear one does not count for much. */
export const learn = (cost: number, took: number, refresh: number) =>
  cost + (took > cost ? Math.min(took - cost, refresh / 3) * 0.1 : (took - cost) * 0.02)

/** How many times it is made smaller and the rhythm at a level. `free`: refreshes that can go before it is less than 60 a second. */
function step({ steps }: Paced, level: number, free: number): [less: number, every: number] {
  const n = level - free + 1
  return n > 0 ? [n % (steps + 1), free + Math.floor(n / (steps + 1))] : [0, level + 1]
}

/** Called about twice a second. `spare`: how much of a refresh stays free. With turns of several it is still that of one. */
export function pace(animations: Paced[], refreshMs: number, spare = 0.25) {
  // 60 Hz is never measured exactly.
  const free = Math.max(1, Math.floor(17 / refreshMs))
  const before = animations.map((a) => {
    const { level, every, costs } = a
    // Rises at once: a file can become ten times as dear from one frame to the next, and until that is noticed it
    // stutters. A few frames that are dearer than the others do not count. Falls slowly, or the rhythm would change with
    // every easy stretch.
    const dear = costs.sort((a, b) => a - b)[Math.floor((costs.length * 2) / 3)]
    if (dear !== undefined) a.cost = Math.max(dear, (a.cost + dear) / 2)
    a.costs = []
    return { level, every, less: step(a, level, free)[0] }
  })
  /** What one frame should cost at another level. */
  const expect = (a: Paced, i: number) => {
    const was = before[i]!
    const [less, every] = step(a, a.level, free)
    const by = CHEAPER ** (less - was.less)
    if (a.level >= was.level) return a.cost * by
    // What it costs to give up less only trying can tell, so this is on the low side.
    return a.cost * (by > 1 ? (1 + by) / 2 : by) * (every < was.every ? LESS : 1)
  }
  let total: number
  for (const a of animations) a.level = 0
  for (;;) {
    // Slowing down whoever costs the most per refresh evens the load out, and spares the cheap ones.
    total = 0
    let most = 0
    let worst: Paced | undefined
    animations.forEach((a, i) => {
      const share = expect(a, i) / step(a, a.level, free)[1]
      total += share
      if (share >= most) {
        most = share
        worst = a
      }
    })
    if (!worst) break
    const [less, every] = step(worst, worst.level, free)
    if (total <= refreshMs * (1 - spare / every) || (every * refreshMs > SLOWEST_MS && less === worst.steps)) break
    worst.level++
  }
  // Consecutive phases, so that slowed animations do not all land on the same refresh.
  let turn = 0
  animations.forEach((a, i) => {
    const was = before[i]!
    let known = 0
    if (a.steps && a.level >= free && was.level < free && ++a.strain < SUSTAINED) a.level = was.level
    else if (a.level > was.level) {
      // Giving up less was too much: back to what worked before, and the next try has to wait twice as long.
      if (a.strain >= TRIED) {
        ;[a.level, known] = a.known
        // Once only. If that is too much now as well, it was not the try.
        a.strain = 0
      }
      a.patience = Math.min(PATIENT, a.patience * 2)
      a.rest = a.patience * (step(a, a.level, free)[0] ? RELUCTANT : 1)
    } else if (a.level < was.level) {
      // Where frames became cheap there is less to be afraid of.
      a.rest -= total < refreshMs * 0.4 ? 8 : 1
      if (a.rest < 0) {
        a.strain = TRIED
        a.known = [was.level, a.cost]
        // One step at a time, as what fails says nothing about the ones before. Unless the next is too much as it is.
        const least = a.level
        a.level = was.level - 1
        if (expect(a, i) > refreshMs * (step(a, a.level, free)[1] - spare)) a.level = least
      } else a.level = was.level
    } else {
      a.strain = 0
      if (!a.level) a.patience = Math.max(1, a.patience * 0.97)
    }
    a.cost = known || expect(a, i)
    const [less, every] = step(a, a.level, free)
    a.every = every
    a.scale = SMALLER ** less
    if (every > 1) a.phase = turn++
  })
}
