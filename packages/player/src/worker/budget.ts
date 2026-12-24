/**
 * Keeps the worker from missing display refreshes: when one frame of everything costs more than the
 * budget, the most expensive animations draw every 2nd, 3rd or 4th refresh, taking turns.
 */
export interface Paced {
  /** Milliseconds one frame costs, averaged. */
  cost: number
  /** Draw on one of this many refreshes. */
  every: number
  phase: number
}

const MAX_MS = 8
const SLOWEST = 4

export function pace(animations: Paced[], refreshMs: number) {
  const budget = Math.min(MAX_MS, refreshMs / 2)
  let total = 0
  for (const a of animations) {
    a.every = 1
    total += a.cost
  }
  while (total > budget) {
    // Slowing down whoever costs the most per refresh evens the load out, and spares the cheap ones.
    let worst: Paced | undefined
    for (const a of animations) {
      if (a.every < SLOWEST && (!worst || a.cost / a.every > worst.cost / worst.every)) worst = a
    }
    if (!worst) break
    total += worst.cost / (worst.every + 1) - worst.cost / worst.every
    worst.every++
  }
  // Consecutive phases, so that slowed animations do not all land on the same refresh.
  let turn = 0
  for (const a of animations) if (a.every > 1) a.phase = turn++
}
