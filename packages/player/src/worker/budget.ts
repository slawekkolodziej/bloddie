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
}

/** Nothing is slowed down any more once it is on screen for longer than this: some 15 frames a second. */
const SLOWEST_MS = 60

export function pace(animations: Paced[], refreshMs: number) {
  for (const a of animations) a.every = 1
  for (;;) {
    // Slowing down whoever costs the most per refresh evens the load out, and spares the cheap ones.
    let total = 0
    let worst: Paced | undefined
    for (const a of animations) {
      total += a.cost / a.every
      if (!worst || a.cost / a.every > worst.cost / worst.every) worst = a
    }
    // A frame that has one refresh must not miss it. One that has more may take longer now and then.
    if (!worst || total <= refreshMs * (worst.every > 1 ? 0.8 : 0.5) || worst.every * refreshMs > SLOWEST_MS) break
    worst.every++
  }
  // Consecutive phases, so that slowed animations do not all land on the same refresh.
  let turn = 0
  for (const a of animations) if (a.every > 1) a.phase = turn++
}
