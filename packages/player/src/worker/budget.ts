/**
 * Finds the fastest even rhythm the worker can keep: when one frame of everything takes too much of a display
 * refresh, the most expensive animations draw on every 2nd, 3rd, ... one, taking turns.
 */
export interface Paced {
  /** Milliseconds one frame costs: rather one of the dear ones than the average. */
  cost: number
  /** Draw on one of this many refreshes. */
  every: number
  phase: number
  /** How often it has to be found cheap enough before it draws more often, and how often that still is. */
  patience: number
  rest: number
}

/** Nothing is slowed down any more once it is on screen for longer than this: some 15 frames a second. */
const SLOWEST_MS = 60
/** How much of a refresh stays free. With turns of several refreshes it is still one of them that has to. */
const SPARE = 0.25
/**
 * What is left of the cost of a frame when there are more of them. Processors slow down when they have little to do:
 * on an iPhone, frames that take 6 ms at 60 per second take 8 to 11 at 30.
 */
const LESS = 0.7
/** Times that make about half a minute. */
const PATIENT = 64

/**
 * What frames cost, after one more. Falls slowly, so that the rhythm does not change with every easy stretch, and a
 * single dear frame does not count for much.
 */
export const learn = (cost: number, took: number, refresh: number) =>
  cost + (took > cost ? Math.min(took - cost, refresh / 3) * 0.1 : (took - cost) * 0.02)

/** Called about twice a second. */
export function pace(animations: Paced[], refreshMs: number) {
  const before = animations.map((a) => a.every)
  for (const a of animations) a.every = 1
  for (;;) {
    // Slowing down whoever costs the most per refresh evens the load out, and spares the cheap ones.
    let total = 0
    let most = 0
    let worst: Paced | undefined
    animations.forEach((a, i) => {
      const share = (a.cost * (a.every < before[i]! ? LESS : 1)) / a.every
      total += share
      if (share >= most) {
        most = share
        worst = a
      }
    })
    if (!worst || total <= refreshMs * (1 - SPARE / worst.every) || worst.every * refreshMs > SLOWEST_MS) break
    worst.every++
  }
  // Consecutive phases, so that slowed animations do not all land on the same refresh.
  let turn = 0
  animations.forEach((a, i) => {
    const was = before[i]!
    if (a.every > was) {
      // Drawing more often was too much: the next try has to wait twice as long.
      a.rest = a.patience = Math.min(PATIENT, a.patience * 2)
    } else if (a.every < was) {
      if (a.rest-- > 0) a.every = was
      else a.cost *= LESS
    } else if (was < 2) a.patience = Math.max(1, a.patience * 0.97)
    if (a.every > 1) a.phase = turn++
  })
}
