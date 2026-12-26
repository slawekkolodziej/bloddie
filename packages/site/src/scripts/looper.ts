/**
 * The memory for taps, which a Lottie file cannot have. It knows which of the four was tapped on which sixteenth of two bars,
 * and tells that one again when the song gets there. It plays nothing itself. Where the song is it sees in the frames
 * that the vessel shows, so it also follows when that slows down.
 */
import { CALM, EARLY, FAINT, LOUD, noteOf, slowed, slowedAt, STOP, TEMPO, TOUCH, UPBEAT } from '../../animations/inside-times.ts'
import type { Player } from 'bloddie'

/** Beats that it lasts, and places in a beat. */
const PASS = 8, GRID = 4, PLACES = PASS * GRID
/** The chord of each bar, as in vessel-score.ts: E minor, C, A minor, B. */
const CHORDS = [0, 0, 1, 1, 2, 2, 0, 3]
/** Who taps while they sleep and is late by less than this, in milliseconds, meant the place before. */
const LATE = 70
/**
 * How long before it sounds one is told to play, in milliseconds. At most as long as a note has silence at its beginning, but
 * the last note of the same one should not be cut off, and at least so long that the way there and the loudspeaker have time.
 */
const MOST = (EARLY * 1000) / 60 - 15, LEAST = 90, RINGS = 60
/** Looks at the song, of which the best counts. */
const LOOKS = 60

interface One { player: Player; turn: number; /** When it sounded last. */ last: number }
interface Tap { who: number; place: number; turn: number; /** The beat for which it was last told to play. */ told: number }

/** A part of the song: how many frames of it have gone by at a beat, and the other way around. */
interface Part { from: number; night: boolean; frames(beat: number): number; beat(frames: number): number }
const evenly = (from: number, first: number, tempo: number, night = false): Part => ({ from, night, frames: (beat) => (beat - first) * tempo, beat: (frames) => first + frames / tempo })

export class Looper {
  #taps: Tap[] = []
  #all: One[]
  #vessel: Player
  /** From the last one to the first, and which of them slows down. */
  #parts: Part[]
  #slowing: Part
  /** Where the song was when somebody looked last, and in beats, -1 while there is none. */
  #part: Part | undefined
  #beat = -1
  /** When that part began, as each look has it: they come late, never early. */
  #began: number[] = []
  count = 0
  changed = (_: number) => {}

  constructor(vessel: Player, four: Player[]) {
    this.#vessel = vessel
    this.#all = four.map((player) => ({ player, turn: 0, last: -Infinity }))
    const from = Object.fromEntries(vessel.info!.markers.map(({ name, start }) => [name, start])) as Record<'awake' | 'slowing' | 'asleep' | 'dawn', number>, { awake, asleep } = TEMPO
    this.#slowing = { from: from.slowing, night: false, frames: (beat) => slowedAt((beat - this.#bend) * awake), beat: (frames) => this.#bend + slowed(frames) / awake }
    this.#parts = [
      // One beat before a phrase, and that four times, for each beat of a bar in which one can wake up.
      ...[3, 2, 1, 0].map((i) => evenly(from.dawn + i * awake - UPBEAT, PASS - 1 - UPBEAT / awake, awake)),
      evenly(from.asleep, 0, asleep, true),
      this.#slowing,
      evenly(from.awake, 0, awake),
    ]
    vessel.on('frame', (frame) => this.#follow(frame))
  }

  get size() { return this.#taps.length }
  clear() { this.#taps = []; this.changed(0) }

  /** The beat after which it slows down. */
  #bend = 0
  get #night() { return !!this.#part?.night }
  /** Where the song is at a time, and when it is at a beat, in milliseconds. */
  #at(time: number) { return this.#part!.beat(((time - Math.min(...this.#began)) * 120) / 1000) }
  #when(beat: number) { return Math.min(...this.#began) + (this.#part!.frames(beat) * 1000) / 120 }
  #follow(frame: number) {
    const now = performance.now(), last = this.#beat, part = this.#parts.find(({ from }) => frame >= from)
    // There is no song yet, or no more until the night begins.
    if (!part || (part === this.#slowing && frame >= part.from + STOP)) return
    const other = part !== this.#part
    if (other && part === this.#slowing) this.#bend = Math.round(last / 4) * 4
    const beat = part.beat(frame - part.from), jumped = beat < last || beat > last + 1
    if (other || jumped) this.#began = []
    this.#part = part
    this.#began.push(now - ((frame - part.from) * 1000) / 120)
    if (this.#began.length > LOOKS) this.#began.shift()
    this.#beat = beat
    // It goes on a moment before a beat, which would be two.
    if (!jumped && Math.floor(beat) !== Math.floor(last)) for (const { player } of this.#all) player.stateMachineFireEvent('beat')
    if (jumped) for (const tap of this.#taps) tap.told = -1
    if (jumped || this.#bar(beat) !== this.#bar(last)) this.#all.forEach((_, who) => this.#prepare(who))
    this.#remind(now)
  }

  #bar(beat: number) { return Math.floor(beat / 4) }
  #chord(beat: number) { return CHORDS[this.#bar(beat + 0.01) % CHORDS.length]! }
  /** What it plays when somebody taps it, as there is no time to ask then. */
  #prepare(who: number) {
    const { player, turn } = this.#all[who]!
    player.stateMachineSetInput('next', noteOf(this.#night || this.#beat < 0 ? TOUCH : LOUD, this.#chord(Math.max(0, this.#beat)), turn))
  }

  /** Tells everybody whose turn is about to come. */
  #remind(now: number) {
    const here = this.#at(now), from = Math.ceil(here * GRID - 0.001)
    for (const tap of this.#taps) {
      const place = from + ((((tap.place - from) % PLACES) + PLACES) % PLACES), beat = place / GRID
      if (Math.abs(tap.told - beat) < 0.01) continue
      const wait = this.#when(beat) - now
      if (wait <= Math.min(MOST, Math.max(LEAST, now + wait - this.#all[tap.who]!.last - RINGS))) this.#play(tap, beat, wait, now)
    }
  }
  #play(tap: Tap, beat: number, wait: number, now: number) {
    const one = this.#all[tap.who]!, off = tap.place % 2 === 1, crowd = this.#taps.length > 20
    tap.told = beat
    one.last = now + wait
    one.player.stateMachineSetInput('note', noteOf(!this.#night ? LOUD : off || crowd ? FAINT : CALM, this.#chord(beat), tap.turn))
    one.player.stateMachineSetInput('early', Math.min(EARLY, (wait * 60) / 1000))
    // From now on it counts itself, and it is right however long it takes until it has heard this.
    one.player.stateMachineFireEvent('hit')
  }

  /** Somebody was tapped at `time`, and has said so. It is playing already, or was only touched, if it sleeps. */
  tapped(who: number, time: number) {
    const one = this.#all[who]!, turn = one.turn++
    this.#vessel.stateMachineSetInput('taps', ++this.count)
    one.last = time
    if (this.#beat < 0) return this.#prepare(who)
    const place = this.#night ? Math.ceil(this.#at(time - LATE) * GRID) : Math.round(this.#at(time) * GRID)
    const tap: Tap = { who, place: ((place % PLACES) + PLACES) % PLACES, turn, told: place / GRID }
    // One of a kind in each place, so that it can never become a mush.
    this.#taps = [...this.#taps.filter((it) => it.who !== who || it.place !== tap.place), tap]
    if (this.#night) {
      // Until now it was only touched. If its place is still to come, it is reminded of it like of all others.
      const now = performance.now(), wait = this.#when(place / GRID) - now
      if (wait > LEAST) tap.told = -1
      else this.#play(tap, place / GRID, Math.max(0, wait), now)
    }
    this.#prepare(who)
    this.changed(this.#taps.length)
  }
}
