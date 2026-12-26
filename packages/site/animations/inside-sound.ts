/**
 * What one hears inside of the drop. All of it is made here from sines, saws and noise. Each part begins on a beat and ends in
 * silence, as there may be a moment without sound between two of them. Even phones can play it: no thump is only bass.
 */
import { BEAT, BURP, FALL, from, GULP, type Part, POP, PUMP, RUN, SHUT, SMALL, to } from './inside-times.ts'
import { luck } from './lottie.ts'

export const RATE = 32_000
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
  /** Fat, short, and a little out of breath. */
  tuba(at: number, n: number, length = 0.2, gain = 0.26) {
    const f = note(n)
    let y = 0
    this.tone(at, length + 0.08, gain, (t) => f * (1 - 0.06 * 2 ** (-t / 0.02)) * (1 + 0.006 * Math.sin(t * 38)), swell(length + 0.08, 0.02, 0.07), (p) => (y += (reed(p) - y) * 0.16) * 1.7, 0.25)
  }
  /** A chord that breathes with the heart. */
  drone(at: number, length: number, notes: number[], gain = 0.055, beat = 1) {
    for (const n of notes) for (const off of [-0.09, 0.07]) {
      let y = 0
      this.tone(at, length, gain * 2 ** (-Math.max(0, n) / 18), note(n + off), (t) => swell(length, 0.5, 0.55)(t) * (0.55 + 0.45 * Math.cos(((t % beat) / beat) * TAU * 0.5) ** 2), (p) => (y += (reed(p) - y) * 0.09) * 2, 0.5)
    }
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
const take = (part: Part, play: (it: Take) => void) => { const it = new Take(to[part] - from[part]); play(it); return it.done() }
const beats = (it: Take, count: number, gain = 0.8, every = BEAT) => { for (let i = 0; i < count; i++) it.heart(s(i * every), gain) }

const minor = [-12, -5, 3], sixth = [-16, -9, 0], fourth = [-19, -7, 2], fifth = [-17, -5, 1]

export const sounds: Record<Exclude<Part, 'inside' | 'further'> | 'stream', () => Float32Array> = {
  charge: () => take('charge', (it) => {
    PUMP.forEach((at, i) => it.heart(s(at), 0.42 + i * 0.1, 0.27 - i * 0.02))
    // Rubber that would rather not.
    const length = s(216)
    it.tone(0, length, 0.1, (t) => 90 * 2 ** ((t / length) ** 2 * 1.6) * (1 + 0.012 * Math.sin(t * 31 * (1 + t / 4))), (t) => (t / length) ** 2, reed, 0.2)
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
  }),
  // Both halves of `inside` in one.
  stream: () => {
    const it = new Take(to.further - from.inside)
    beats(it, 16)
    ;[minor, sixth, fourth, fifth].forEach((chord, i) => it.drone(i * 4, 4.2, chord, i % 2 ? 0.05 : 0.055))
    const tune: [number, number][] = [[0.5, 12], [1.5, 15], [2, 19], [2.75, 17], [4.5, 15], [5.5, 12], [6, 8], [8.5, 14], [9.5, 17], [10, 22], [10.75, 19], [12.5, 13], [13, 16], [13.5, 19], [14.25, 25]]
    for (const [at, n] of tune) { it.bubble(at, n, 0.15); it.bubble(at + 0.375, n, 0.045) }
    for (const at of [3.4, 7.3, 11.6]) for (let i = 0; i < 4; i++) it.bubble(at + i * 0.07 + any() * 0.03, 24 + Math.round(any() * 9), 0.035)
    return it.done()
  },
  red: () => take('red', (it) => {
    beats(it, 2, 0.6)
    // A drum with a skin of its own.
    for (const [at, loud, high] of [[0.03, 0.62, 1], [0.6, 0.36, 1.18], [0.92, 0.22, 1.32], [1.12, 0.12, 1.45]] as const) {
      it.tone(at, 0.9, loud, (t) => 118 * high * (1 + 0.7 * 2 ** (-t / 0.035)) * (1 + 0.07 * Math.sin(t * 58) * 2 ** (-t / 0.18)), hit(0.003, 0.11), triangle, 0.5)
      it.hiss(at, 0.06, loud * 0.5, () => 900, 1, hit(0.001, 0.012))
    }
  }),
  drop: () => take('drop', (it) => {
    beats(it, 2, 0.6)
    // It is ticklish.
    ;[12, 15, 19, 24, 22, 19, 24, 27].forEach((n, i) => {
      const at = 0.03 + i * 0.115 + (i > 4 ? 0.12 : 0), f = note(n)
      it.tone(at, 0.11, 0.17, (t) => f * (1 + 0.22 * Math.sin((t / 0.11) * Math.PI)), swell(0.11, 0.012, 0.06), mallet, 0.6)
    })
    for (let i = 0; i < 6; i++) it.bubble(1.18 + i * 0.075, 20 + i * 2, 0.07)
  }),
  white: () => take('white', (it) => {
    beats(it, 2, 0.6)
    it.tuba(0.04, -9, 0.13, 0.42); it.tuba(0.24, -14, 0.34, 0.46)
    // It salutes.
    it.tone(0.72, 0.1, 0.1, slide(500, 1500, 0.08), swell(0.1, 0.03, 0.03), triangle)
    it.hiss(0.82, 0.09, 0.8, () => 2300, 2, hit(0.001, 0.012), 0.6)
    it.tuba(1.24, -9, 0.1, 0.3); it.tuba(1.42, -9, 0.1, 0.3)
  }),
  germ: () => take('germ', (it) => {
    for (const at of [0, 60, 120, 180, 240]) it.heart(s(at), at === 120 ? 0.75 : 0.6)
    it.tone(0.03, 0.42, 0.17, (t) => slide(740, 1500, 0.1)(t) * (1 + 0.06 * Math.sin(t * 95)), swell(0.42, 0.02, 0.2), triangle, 0.6)
    // Little feet, and somebody large who is not in a hurry.
    const steps = 20, each = s(GULP - RUN) / steps
    for (let i = 0; i < steps; i++) it.tone(s(RUN) + i * each, 0.06, 0.13, 620 + (i % 2) * 190 + i * 14, hit(0.001, 0.014), sine, 0.4)
    ;[-12, -9, -12, -8, -12, -7, -6, -5, -4, -3].forEach((n, i) => it.tuba(s(RUN) + i * each * 2, n, 0.13, 0.32))
    it.tone(s(GULP), 0.3, 0.42, (t) => (t < 0.12 ? slide(330, 120, 0.12)(t) : slide(150, 420, 0.13)(t - 0.12)), swell(0.3, 0.01, 0.06), mallet, 0.4)
    it.hiss(s(GULP) + 0.02, 0.1, 0.4, () => 700, 3, hit(0.004, 0.03))
    // Excuse me.
    let y = 0
    it.tone(s(BURP), 0.5, 0.42, (t) => slide(92, 64, 0.5)(t) * (1 + 0.16 * noise()), swell(0.5, 0.04, 0.16), (p) => (y += (reed(p) - y) * 0.2) * 1.7, 0.6)
    it.bubble(s(BURP) + 0.56, 26, 0.07)
  }),
  dance: () => take('dance', (it) => {
    const beat = 0.5
    const roots = [-12, -12, -16, -16, -19, -19, -17, -12]
    for (let i = 0; i < 16; i++) {
      const last = i === 15, root = roots[i >> 1]!
      it.heart(i * beat, 0.62, 0.5)
      if (last) break
      it.tuba(i * beat, i % 2 ? root + 7 : root, 0.17, 0.34)
      for (const n of [0, 3, 7]) it.tone((i + 0.5) * beat, 0.12, 0.045, note(root + 12 + n), hit(0.004, 0.035), triangle, 0.4)
      it.hiss((i + 0.5) * beat, 0.05, 0.2, () => 4200, 2, hit(0.001, 0.012), 0.2)
    }
    // In quarters of a beat.
    const tune: [number, number][] = [[0, 12], [3, 15], [4, 19], [6, 19], [8, 20], [10, 19], [12, 15], [14, 12], [16, 10], [19, 12], [20, 13], [22, 17], [24, 16], [26, 13], [28, 16], [30, 19], [32, 24], [35, 22], [36, 19], [38, 15], [40, 17], [42, 14], [44, 10], [46, 14], [48, 13], [50, 16], [52, 19], [54, 22], [56, 24], [58, 19], [60, 24]]
    for (const [at, n] of tune) { it.bubble((at * beat) / 4, n, 0.2); it.tone((at * beat) / 4, 0.2, 0.05, note(n), hit(0.004, 0.05), triangle, 0.5) }
  }),
  sleep: () => take('sleep', (it) => {
    beats(it, 4, 0.5, BEAT * 2)
    it.drone(0, 7.9, [-12, -5, 3], 0.045, 2)
    for (const at of [0.3, 4.3]) {
      it.hiss(at, 1.5, 0.16, (t) => 260 + 320 * t, 3, (t) => swell(1.5, 0.9, 0.35)(t) * (0.6 + 0.4 * Math.sin(t * 160)))
      it.hiss(at + 1.9, 1.5, 0.1, (t) => 900 - 380 * t, 4, swell(1.5, 0.25, 1.1))
    }
    ;[[1, 19], [2, 15], [3, 12], [5, 17], [6, 15], [6.5, 14], [7, 12]].forEach(([at, n]) => it.bubble(at!, n!, 0.08))
  }),
  leave: () => take('leave', (it) => {
    it.hiss(0, 0.62, 0.4, (t) => 240 * 2 ** (t * 4.6), 2.4, (t) => Math.min(1, t / 0.5) ** 2, 0.4)
    it.tone(0, s(SHUT), 0.14, slide(150, 900, s(SHUT)), (t) => (t / s(SHUT)) ** 2, triangle, 0.5)
    it.tone(s(SHUT), 0.5, 0.5, slide(210, 60, 0.12), hit(0.003, 0.08), sine, 0.4)
    it.tone(s(SHUT) + 0.06, s(SMALL - SHUT), 0.07, slide(520, 170, 0.8), swell(s(SMALL - SHUT), 0.05, 0.3), triangle, 0.4)
    it.bubble(s(SMALL), 12, 0.2); it.bubble(s(SMALL) + 0.12, 24, 0.13)
  }),
}

export function wav(samples: Float32Array) {
  const data = Buffer.alloc(44 + samples.length * 2)
  data.write('RIFF'); data.writeUInt32LE(data.length - 8, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22)
  data.writeUInt32LE(RATE, 24); data.writeUInt32LE(RATE * 2, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34); data.write('data', 36); data.writeUInt32LE(samples.length * 2, 40)
  samples.forEach((y, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, y)) * 32767), 44 + i * 2))
  return data
}
