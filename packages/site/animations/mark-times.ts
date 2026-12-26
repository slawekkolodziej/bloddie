/**
 * What the name can do, in frames of 1/60 s. Its script plays these, and mark.ts draws them. This imports nothing: the page
 * would have to load it, too.
 */

/** On its own, again and again: it gets bored, crouches, jumps, and lands. `CALM` is when everybody stands again. */
export const IDLE = [0, 540] as const, CROUCH = 144, JUMP = 152, HIT = 214, CALM = HIT + 62
/** Somebody holds it, for as long as it can: that is `charge` in inside-times.ts. Then it is at its end, and what is in `AGAIN` can go on. */
export const HELD = 216
export const HOLD = [540, 540 + HELD + 36] as const, AGAIN = [540 + HELD, HOLD[1]] as const, PUSHED = 8
/** What a relief. They end on the ground, as flat as it is at `FLAT`, where the landing of `IDLE` goes on. */
export const HIGH = [HOLD[1], HOLD[1] + 84] as const, HIGHEST = [HIGH[1], HIGH[1] + 100] as const, FLAT = HIT + 3
/** It has burst, and there is a gap in the name. */
export const GONE = [HIGHEST[1], HIGHEST[1] + 50] as const, END = GONE[1]
