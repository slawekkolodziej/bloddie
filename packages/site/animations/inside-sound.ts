/**
 * What one hears on the way in and out. All of it is made here from sines, saws and noise. Each part ends in silence. Even
 * phones can play it: no thump is only bass.
 */
import { RATE } from './vessel-sound.ts'
import { FALL, from, type Part, POP, PUMP, SHUT, to } from './inside-times.ts'
import { luck } from './lottie.ts'

const FPS = 60, TAU = Math.PI * 2
const any = luck(77), noise = () => any() * 2 - 1
/** D is 0, and the octave below the middle one. */
const note = (n: number) => 146.83 * 2 ** (n / 12)

type Wave = (phase: number) => number
const sine: Wave = (p) => Math.sin(p * TAU)
const triangle: Wave = (p) => 1 - 4 * Math.abs(((p + 0.25) % 1) - 0.5)
/** With few overtones, so that nothing folds back. */
const reed: Wave = (p) => { let y = 0; for (let k = 1; k < 8; k++) y += Math.sin(p * k * TAU) / k; return y * 0.6 }
const mallet: Wave = (p) => Math.sin(p * TAU) + 0.18 * Math.sin(p * 4 * TAU)

/** Up in `rise` seconds, and down with the half-life `half`. */
const hit = (rise: number, half: number) => (t: number) => Math.min(1, t / rise) * 2 ** (-t / half)
/** Up, stays, and down until `length`. */
const swell = (length: number, rise: number, fall: number) => (t: number) => Math.max(0, Math.min(1, t / rise, (length - t) / fall)) ** 1.5
const slide = (a: number, b: number, time: number) => (t: number) => a * (b / a) ** Math.min(1, t / time)

class Take {
  readonly dry: Float32Array
  /** What goes to the walls. */
  readonly wet: Float32Array
  constructor(frames: number) { this.dry = new Float32Array(Math.round((frames / FPS) * RATE)); this.wet = this.dry.slice() }

  #add(at: number, length: number, wet: number, sample: (t: number) => number) {
    const first = Math.round(at * RATE)
    for (let i = 0; i < length * RATE && first + i < this.dry.length; i++) { const y = sample(i / RATE); this.dry[first + i]! += y; this.wet[first + i]! += y * wet }
  }
  tone(at: number, length: number, gain: number, pitch: number | ((t: number) => number), shape: (t: number) => number, wave = sine, wet = 0.3) {
    let phase = 0
    const last = 0.01
    this.#add(at, length, wet, (t) => { phase = (phase + (typeof pitch === 'number' ? pitch : pitch(t)) / RATE) % 1; return wave(phase) * shape(t) * gain * Math.min(1, (length - t) / last) })
  }
  /** Noise around a pitch. */
  hiss(at: number, length: number, gain: number, pitch: (t: number) => number, narrow: number, shape: (t: number) => number, wet = 0.3) {
    let low = 0, band = 0
    this.#add(at, length, wet, (t) => {
      const f = 2 * Math.sin((Math.PI * Math.min(pitch(t), RATE / 7)) / RATE)
      low += f * band
      band += f * (noise() - low - band / narrow)
      return band * shape(t) * gain * Math.min(1, (length - t) / 0.01)
    })
  }

  /** Lub, dub. */
  heart(at: number, gain = 1, gap = 0.27) {
    for (const [late, loud, high] of [[0, 1, 1], [gap, 0.62, 1.22]] as const) {
      this.tone(at + late, 0.4, 0.62 * gain * loud, (t) => (46 + 62 * 2 ** (-t / 0.03)) * high, hit(0.006, 0.07), sine, 0.12)
      this.tone(at + late, 0.25, 0.2 * gain * loud, (t) => (120 + 90 * 2 ** (-t / 0.02)) * high, hit(0.004, 0.035), triangle, 0.2)
      this.hiss(at + late, 0.12, 0.24 * gain * loud, () => 420 * high, 1.2, hit(0.002, 0.018), 0.2)
    }
  }
  /** Something round under water. */
  bubble(at: number, n: number, gain = 0.2) {
    const f = note(n)
    this.tone(at, 0.5, gain, (t) => f * (1 - 0.28 * 2 ** (-t / 0.018)), hit(0.004, 0.075), mallet, 0.7)
  }
  /** With an echo of the walls, and not too loud. */
  done() {
    const { dry, wet } = this, out = dry.slice()
    for (const [delay, back] of [[1187, 0.74], [1481, 0.72], [1733, 0.71], [1999, 0.69]] as const) {
      const line = new Float32Array(delay)
      let soft = 0
      for (let i = 0; i < out.length; i++) { const y = line[i % delay]!; soft += (y - soft) * 0.35; line[i % delay] = wet[i]! + soft * back; out[i]! += y * 0.2 }
    }
    const fade = 0.09 * RATE
    let blocked = 0, last = 0
    for (let i = 0; i < out.length; i++) {
      // Without what no speaker plays.
      blocked = 0.996 * (blocked + out[i]! - last)
      last = out[i]!
      out[i] = Math.tanh(blocked * 1.15) * 0.86 * Math.min(1, i / 40, (out.length - i) / fade)
    }
    return out
  }
}

const s = (frames: number) => frames / FPS
/** Within `leave`: it has landed. */
const SMALL = to.leave - from.leave
const take = (part: Part, play: (it: Take) => void, end = to[part]) => { const it = new Take(end - from[part]); play(it); return it.done() }

export const sounds: Record<'charge' | 'burst' | 'leave', () => Float32Array> = {
  charge: () => take('charge', (it) => {
    PUMP.forEach((at, i) => it.heart(s(at), 0.42 + i * 0.1, 0.27 - i * 0.02))
    // Rubber that would rather not. The page has begun with that (voice.ts), and this goes on.
    const length = s(216)
    it.tone(0, length, 0.1, (t) => 82.4 * 3 ** ((t / length) ** 2) * (1 + 0.012 * Math.sin(t * 31 * (1 + t / 4))), (t) => (t / length) ** 2, reed, 0.2)
    for (const [at, high] of [[1.5, 420], [2.3, 560], [2.95, 690], [3.3, 830]] as const) it.tone(at, 0.24, 0.05, (t) => high * (1 + 1.1 * t) * (1 + 0.05 * Math.sin(t * 190)), swell(0.24, 0.05, 0.12), triangle, 0.4)
  }),
  burst: () => take('burst', (it) => {
    it.tone(0, s(POP), 0.1, slide(300, 520, s(POP)), swell(s(POP), 0.03, 0.02), triangle)
    it.hiss(s(POP), 0.3, 0.7, slide(2600, 300, 0.12), 1.2, hit(0.001, 0.03), 0.8)
    it.tone(s(POP), 0.8, 0.6, slide(300, 48, 0.2), hit(0.002, 0.12), sine, 0.5)
    // The fall, and where it goes by.
    it.hiss(s(POP), 2.7, 0.34, (t) => 1500 * 2 ** (-t * 1.35) + 160, 2.2, (t) => swell(2.7, 0.12, 2)(t))
    it.tone(s(POP) + 0.05, 2.1, 0.13, (t) => 880 * 2 ** (-t * 1.45) * (1 + 0.02 * Math.sin(t * 34)), swell(2.1, 0.08, 1.3), triangle, 0.7)
    FALL.slice(0, -1).forEach((at, i) => it.hiss(s(at), 0.22, 0.3, slide(900 - i * 90, 220, 0.2), 2, hit(0.03, 0.05), 0.6))
    it.bubble(2.35, 7, 0.2); it.bubble(2.47, 12, 0.18); it.bubble(2.56, 19, 0.12)
  }, to.fall),
  leave: () => take('leave', (it) => {
    it.hiss(0, 0.62, 0.4, (t) => 240 * 2 ** (t * 4.6), 2.4, (t) => Math.min(1, t / 0.5) ** 2, 0.4)
    it.tone(0, s(SHUT), 0.14, slide(150, 900, s(SHUT)), (t) => (t / s(SHUT)) ** 2, triangle, 0.5)
    it.tone(s(SHUT), 0.5, 0.5, slide(210, 60, 0.12), hit(0.003, 0.08), sine, 0.4)
    it.tone(s(SHUT) + 0.06, s(SMALL - SHUT), 0.07, slide(520, 170, 0.8), swell(s(SMALL - SHUT), 0.05, 0.3), triangle, 0.4)
    it.bubble(s(SMALL), 12, 0.2); it.bubble(s(SMALL) + 0.12, 24, 0.13)
  }, to.landing),
}
