/**
 * Frame boundaries of `pulse.ts`:
 * - `0..PULSE_LOOP` is a 12-beat running loop (4608 px wide).
 * - After a sprint, the runner stops at the nearest checkpoint (`384`, `768`, or `1152`) and plays the matching
 *   168-frame panting rest whose ECG line sits at that exact checkpoint offset — zero cut entering or leaving.
 */
export const PULSE_LOOP = 1152
export const PULSE_REST = 168
export const PULSE_STOPS: readonly { at: number; rest: readonly [number, number]; resume: number }[] = [
  { at: 384, rest: [PULSE_LOOP + PULSE_REST, PULSE_LOOP + PULSE_REST * 2], resume: 384 },
  { at: 768, rest: [PULSE_LOOP + PULSE_REST * 2, PULSE_LOOP + PULSE_REST * 3], resume: 768 },
  { at: 1152, rest: [PULSE_LOOP, PULSE_LOOP + PULSE_REST], resume: 0 },
]
export const PULSE_TOTAL = PULSE_LOOP + PULSE_REST * 3
