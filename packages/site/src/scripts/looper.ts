/**
 * The memory for taps, which a Lottie file cannot have. It knows which of the four was tapped on which sixteenth of two bars,
 * and tells that one again when the song gets there. It plays nothing itself. Where the song is it sees in the frame
 * that the castle shows, so it also follows when that slows down.
 */
import { CALM, EARLY, FAINT, LOUD, noteOf, TEMPO, TOUCH } from '../../animations/inside-times.ts'
import type { Player } from 'bloddie'

/** Beats that it lasts, and places in a beat. */
const PASS = 8, GRID = 4, PLACES = PASS * GRID
/** The chord of each bar, as in castle-score.ts: E minor, C, A minor, B. */
const CHORDS = [0, 0, 1, 1, 2, 2, 0, 3]
/** Who taps while they sleep and is late by less than this, in milliseconds, meant the place before. */
const LATE = 70
/** A note begins some frames before it sounds. That long at most, in milliseconds, and how long the one before may sound at least. */
const AHEAD = (EARLY * 1000) / 60, RINGS = 100

interface One { player: Player; turn: number; /** When it sounded last. */ last: number; /** What it shows, and since when. */ frame: number }
interface Tap { who: number; place: number; turn: number; /** The beat for which it was last told to play. */ told: number }

export class Looper {
  #taps: Tap[] = []
  #all: One[]
  #castle: Player
  #awake = 0
  #asleep = 0
  /** Where the song was at which time, and how many beats go by in a millisecond. */
  #beat = -1
  #time = 0
  #pace = 0
  #night = false
  /** Milliseconds between telling somebody to play and its first frame. */
  #way = 25
  count = 0
  changed = (_: number) => {}

  constructor(castle: Player, four: Player[]) {
    this.#castle = castle
    this.#all = four.map((player) => ({ player, turn: 0, last: -Infinity, frame: 0 }))
    for (const { name, start } of castle.info!.markers) if (name === 'awake') this.#awake = start; else if (name === 'asleep') this.#asleep = start
    castle.on('frame', (frame) => this.#follow(frame))
  }

  get size() { return this.#taps.length }
  clear() { this.#taps = []; this.changed(0) }

  #follow(frame: number) {
    const now = performance.now(), night = frame >= this.#asleep
    if (frame < this.#awake) return void (this.#beat = -1)
    const beat = night ? (frame - this.#asleep) / TEMPO.asleep : (frame - this.#awake) / TEMPO.awake
    const moved = beat - this.#beat, passed = now - this.#time, usual = 120 / 1000 / (night ? TEMPO.asleep : TEMPO.awake)
    const jumped = this.#beat < 0 || night !== this.#night || moved < 0 || moved > passed * usual * 2 + 0.2
    // It never goes faster than usual, but slower.
    this.#pace = jumped ? usual : this.#pace + (Math.min(usual, moved / Math.max(1, passed)) - this.#pace) * (passed > 4 ? 0.35 : 0)
    if (jumped || Math.floor(beat) !== Math.floor(this.#beat)) for (const { player } of this.#all) player.stateMachineFireEvent('beat')
    const bar = this.#bar(beat + this.#way * this.#pace)
    const turned = jumped || bar !== this.#bar(this.#beat + this.#way * this.#pace)
    this.#beat = beat
    this.#time = now
    this.#night = night
    if (jumped) for (const tap of this.#taps) if (tap.told > beat + PASS || tap.told < beat - PASS) tap.told = -1
    if (turned) this.#all.forEach((_, who) => this.#prepare(who))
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
    const from = Math.ceil(this.#beat * GRID - 0.001)
    for (const tap of this.#taps) {
      const place = from + ((((tap.place - from) % PLACES) + PLACES) % PLACES), beat = place / GRID
      if (tap.told >= beat - 0.01 && tap.told < beat + PASS / 2) continue
      const wait = (beat - this.#beat) / this.#pace, one = this.#all[tap.who]!
      // As early as the last note of the same one allows, since it has only one voice.
      const ahead = Math.min(AHEAD + this.#way - 17, Math.max(this.#way + 20, now + wait - one.last - RINGS))
      if (wait <= ahead) this.#play(tap, beat, wait, now)
    }
  }
  #play(tap: Tap, beat: number, wait: number, now: number) {
    const { player } = this.#all[tap.who]!, off = tap.place % 2 === 1, crowd = this.#taps.length > 20
    tap.told = beat
    this.#all[tap.who]!.last = now + wait
    player.stateMachineSetInput('note', noteOf(!this.#night ? LOUD : off || crowd ? FAINT : CALM, this.#chord(beat), tap.turn))
    player.stateMachineSetInput('early', Math.min(EARLY, Math.max(0, ((wait - this.#way) * 60) / 1000)))
    player.stateMachineFireEvent('hit')
  }

  /** Somebody was tapped at `time`, and has said so. It is playing already, or was only touched, if it sleeps. */
  tapped(who: number, time: number) {
    const one = this.#all[who]!, now = performance.now()
    this.#castle.stateMachineSetInput('taps', ++this.count)
    const turn = one.turn++
    one.last = time
    if (this.#beat < 0) return this.#prepare(who)
    const heard = this.#beat + (time - this.#time) * this.#pace
    const place = this.#night ? Math.ceil((heard - LATE * this.#pace) * GRID) : Math.round(heard * GRID)
    const beat = place / GRID, tap: Tap = { who, place: ((place % PLACES) + PLACES) % PLACES, turn, told: beat }
    // One of a kind in each place, so that it can never become a mush.
    this.#taps = [...this.#taps.filter((it) => it.who !== who || it.place !== tap.place), tap]
    if (this.#night) {
      const wait = Math.max(0, (beat - this.#beat) / this.#pace - (now - this.#time))
      // The next frame of the castle does it in time, or it is time now.
      if (wait > this.#way + 20) tap.told = beat - PASS
      else this.#play(tap, beat, wait, now)
    }
    this.#prepare(who)
    this.changed(this.#taps.length)
  }
}
