/**
 * When what happens inside of the drop, in frames, for both the drawing and the sound. All parts of the vessel begin on a
 * beat, so one can take over from another with the smallest of steps.
 */
export const BEAT = 60
const parts = {
  /** Somebody holds the drop, and it fills. */
  charge: 216,
  burst: 180,
  /** Two halves, one after the other: sound goes on between neighbours. */
  inside: 480,
  further: 480,
  /** What the residents do when somebody pokes them. */
  red: 120,
  drop: 120,
  white: 120,
  germ: 300,
  /** For who has met them all. */
  dance: 480,
  sleep: 480,
  leave: 120,
}
export type Part = keyof typeof parts
let at = 0
export const from = {} as Record<Part, number>
export const to = {} as Record<Part, number>
for (const [name, length] of Object.entries(parts) as [Part, number][]) { from[name] = at; to[name] = at += length }
export const END = at

/** The heart while the drop fills, faster and faster, from the beginning of `charge`. */
export const PUMP = [8, 56, 98, 132, 160, 184, 204]
/** When the vessel makes its steps after the burst: as many a second as there is speed left. */
export const FALL = [18, 34, 52, 74, 101, 136, 180]
/** Within `burst`. */
export const POP = 14
/** Within `germ`: it runs, it is caught, and that has consequences. */
export const RUN = 30, GULP = 192, BURP = 246
/** Within `leave`: the red has closed, and the drop has its size again. */
export const SHUT = 34, SMALL = 84
