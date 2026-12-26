/** When what happens inside of the drop, for the drawings, the sounds, and the script that listens to the taps. */

/** The drop itself, in frames of 1/60 s. */
const parts = {
  /** Nobody holds it. The page waits until it has seen both of these, as they say that there is a picture. */
  empty: 2,
  /** Somebody holds the drop, and it fills. */
  charge: 216,
  /** It bursts, until its red covers everything. */
  burst: 25,
  /** Then that opens, and one falls. */
  fall: 155,
  /** Everything is behind it now. */
  still: 1,
  leave: 88,
  /** It is back in the name, which goes on from here. The sound goes on, too. */
  landing: 36,
}
export type Part = keyof typeof parts
let at = 0
export const from = {} as Record<Part, number>
export const to = {} as Record<Part, number>
for (const [name, length] of Object.entries(parts) as [Part, number][]) { from[name] = at; to[name] = at += length }
export const END = at

/** The heart while the drop fills, faster and faster, from the beginning of `charge`. */
export const PUMP = [8, 56, 98, 132, 160, 184, 204]
/** When the vessel makes its steps, from `burst` on: as many a second as there is speed left. */
export const FALL = [18, 34, 52, 74, 101, 136, 180]
/** Within `burst`. */
export const POP = 14
/** Within `leave`: the red has closed, and nobody is behind it any more. */
export const SHUT = 34, GONE = 43

/** The vessel: a beat awake and one asleep, in frames of 1/120 s. That is 96 and 54 a minute. */
export const TEMPO = { awake: 75, asleep: 133 }
/**
 * The song never jumps on a beat but so many frames before one, where no sound begins. So what comes then is planned in time.
 */
export const UPBEAT = 16
/**
 * On its way to sleep the song is a record that somebody stops: from full speed to none in `STOP` frames, evenly. How far it
 * has come after so many of them, in frames from the beat that comes next, and after how many it has come so far.
 */
export const STOP = 300
export const slowed = (t: number) => Math.min(t, STOP) - Math.min(t, STOP) ** 2 / (2 * STOP) - UPBEAT
export const slowedAt = (far: number) => (far + UPBEAT > STOP / 2 ? Infinity : STOP * (1 - Math.sqrt(1 - (2 * (far + UPBEAT)) / STOP)))

/** What one of the four plays, in frames of 1/60 s: 48 notes, each with a moment before it, and so far apart that nobody plans the next. */
export const NOTE = 480, EARLY = 14
/** How they can play a note, and for each of these there are three to each of the four chords. */
export const LOUD = 0, CALM = 1, FAINT = 2, TOUCH = 3, TURNS = 3
export const noteOf = (how: number, chord: number, turn: number) => (how * 4 + chord) * TURNS + (turn % TURNS)
