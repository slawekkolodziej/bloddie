/**
 * The memory for taps, which a Lottie file cannot have. It knows which of the four was tapped on which sixteenth of two bars,
 * and tells that one again when the song gets there. It plays nothing itself. Where the song is it sees in the frames
 * that the castle shows, so it also follows when that slows down.
 */
import { CALM, EARLY, FAINT, LOUD, noteOf, SLOWER, TEMPO, TOUCH, UPBEAT } from '../../animations/inside-times.ts'
import type { Player } from 'bloddie'

/** Beats that it lasts, and places in a beat. */
const PASS = 8, GRID = 4, PLACES = PASS * GRID
/** The chord of each bar, as in castle-score.ts: E minor, C, A minor, B. */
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

export class Looper {
  #taps: Tap[] = []
  #all: One[]
  #castle: Player
  #awake = 0
  #asleep = 0
  /** Where the song was when somebody looked last, in beats, -1 while there is none, and how many go by in a millisecond. */
  #beat = -1
  #pace = 0
  #slower = 1
  #night = false
  /** When its beginning was, as each look has it: they come late, never early. */
  #began: number[] = []
  count = 0
  changed = (_: number) => {}

  constructor(castle: Player, four: Player[]) {
    this.#castle = castle
    this.#all = four.map((player) => ({ player, turn: 0, last: -Infinity }))
    for (const { name, start } of castle.info!.markers) if (name === 'awake') this.#awake = start; else if (name === 'asleep') this.#asleep = start
    castle.on('frame', (frame) => this.#follow(frame))
    castle.on('stateMachineStateEntered', ({ state }) => {
      const slower = state.startsWith('slower') ? SLOWER[Number(state.slice(6))]! : 1
      if (slower !== this.#slower) this.#began = []
      this.#slower = slower
    })
  }

  get size() { return this.#taps.length }
  clear() { this.#taps = []; this.changed(0) }

  /** Where the song is at a time. */
  #at(time: number) { return (time - Math.min(...this.#began)) * this.#pace }
  #follow(frame: number) {
    const now = performance.now(), night = frame >= this.#asleep, last = this.#beat
    // It is on its way to a beat from somewhere else.
    if (frame < this.#awake || (!night && frame >= this.#asleep - UPBEAT)) return
    const beat = night ? (frame - this.#asleep) / TEMPO.asleep : (frame - this.#awake) / TEMPO.awake
    this.#pace = (0.12 * this.#slower) / (night ? TEMPO.asleep : TEMPO.awake)
    const jumped = last < 0 || night !== this.#night || beat < last || beat > last + 1
    if (jumped) this.#began = []
    this.#began.push(now - beat / this.#pace)
    if (this.#began.length > LOOKS) this.#began.shift()
    this.#beat = beat
    this.#night = night
    if (Math.floor(beat) !== Math.floor(last)) for (const { player } of this.#all) player.stateMachineFireEvent('beat')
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
      const wait = (beat - here) / this.#pace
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
    this.#castle.stateMachineSetInput('taps', ++this.count)
    one.last = time
    if (this.#beat < 0) return this.#prepare(who)
    const heard = this.#at(time)
    const place = this.#night ? Math.ceil((heard - LATE * this.#pace) * GRID) : Math.round(heard * GRID)
    const tap: Tap = { who, place: ((place % PLACES) + PLACES) % PLACES, turn, told: place / GRID }
    // One of a kind in each place, so that it can never become a mush.
    this.#taps = [...this.#taps.filter((it) => it.who !== who || it.place !== tap.place), tap]
    if (this.#night) {
      // Until now it was only touched. If its place is still to come, it is reminded of it like of all others.
      const now = performance.now(), wait = (place / GRID - this.#at(now)) / this.#pace
      if (wait > LEAST) tap.told = -1
      else this.#play(tap, place / GRID, Math.max(0, wait), now)
    }
    this.#prepare(who)
    this.changed(this.#taps.length)
  }
}
