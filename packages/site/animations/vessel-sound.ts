/**
 * All samples of the song and of the four, made here from sines, saws and noise. Nothing is recorded, nothing is borrowed.
 * One is a list of channels, one or two, with numbers from -1 to 1.
 */
export const RATE = 32_000
const TAU = Math.PI * 2
/** Always the same luck. */
export const luck = (s: number) => { let x = s * 2654435761 >>> 0 || 1; return () => ((x ^= x << 13, x ^= x >>> 17, x ^= x << 5, x >>>= 0), x / 4294967296) }
let seed = 1
const noises = () => { const r = luck(++seed); return () => r() * 2 - 1 }
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)
const make = (secs: number, fn: (t: number) => number) => { const out = new Float32Array(Math.round(secs * RATE)); for (let i = 0; i < out.length; i++) out[i] = fn(i / RATE); return out }
/** Up in `rise`, down with this half-life. */
const hit = (rise: number, half: number) => (t: number) => Math.min(1, t / rise) * 2 ** (-Math.max(0, t - rise) / half)
const swell = (len: number, rise: number, fall: number) => (t: number) => Math.sin(Math.max(0, Math.min(1, t / rise, (len - t) / fall)) * Math.PI / 2) ** 2
const sine = () => { let p = 0; return (f: number) => { p = (p + f / RATE) % 1; return Math.sin(p * TAU) } }
/** A saw without what would fold back. */
const saw = (start = 0) => {
  let p = start
  return (f: number) => {
    const d = f / RATE
    p = (p + d) % 1
    let y = 2 * p - 1
    if (p < d) { const t = p / d; y -= t + t - t * t - 1 } else if (p > 1 - d) { const t = (p - 1) / d; y -= t * t + t + t + 1 }
    return y
  }
}
/** Lets low sounds pass. All three parts of the sound are in `low`, `band` and `high`. */
const filter = (q = 0.7) => {
  let a = 0, b = 0
  const it = Object.assign((x: number, f: number) => {
    const g = Math.tan(Math.PI * Math.min(f, RATE * 0.45) / RATE), k = 1 / q, d = 1 / (1 + g * (g + k)), v1 = d * (a + g * (x - b)), v2 = b + g * v1
    a = 2 * v1 - a; b = 2 * v2 - b
    it.low = v2; it.band = v1 * k; it.high = x - k * v1 - v2
    return v2
  }, { low: 0, band: 0, high: 0 })
  return it
}
const soft = (x: number, k = 1.5) => Math.tanh(x * k) / Math.tanh(k)
/** A hall: the sound goes to eight lines that feed each other. `dark` 0..1. Answers left and right. */
function room(x: Float32Array, { long, half = 0.5, wet = 0.4, dry = 1, dark = 0.4, size = 1 }: { long: number; half?: number; wet?: number; dry?: number; dark?: number; size?: number }): [Float32Array, Float32Array] {
  const n = Math.round(long * RATE), lens = [809, 1021, 1187, 1361, 1523, 1693, 1867, 2039].map((l) => Math.round(l * size)), lines = lens.map((l) => new Float32Array(l)), lows = lens.map(() => 0)
  const back = lens.map((l) => 2 ** (-(l / RATE) / half)), left = new Float32Array(n), right = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const y = lines.map((line, j) => (lows[j]! += (line[i % lens[j]!]! - lows[j]!) * (1 - dark * 0.85))), sum = y.reduce((a, b) => a + b, 0) / 4, s = x[i] ?? 0
    for (let j = 0; j < 8; j++) lines[j]![i % lens[j]!] = s * 0.5 + (y[j]! - sum) * back[j]!
    left[i] = s * dry + wet * (y[0]! - y[2]! + y[4]! - y[6]!); right[i] = s * dry + wet * (y[1]! - y[3]! + y[5]! - y[7]!)
  }
  return [left, right]
}
/** Ends in silence, starts from it, without what no speaker plays, and as loud as all others. */
function finish(channels: Float32Array[], peak = 0.9, tail = 0.05) {
  let most = 0
  for (const x of channels) { let low = 0; const k = 1 - Math.exp(-TAU * 22 / RATE); for (let i = 0; i < x.length; i++) { low += (x[i]! - low) * k; x[i] = (x[i]! - low) * Math.min(1, i / 24, (x.length - i) / (tail * RATE)); most = Math.max(most, Math.abs(x[i]!)) } }
  for (const x of channels) for (let i = 0; i < x.length; i++) x[i]! *= peak / most
  return channels
}

const thump = (f: number, half: number, click = 0.25) => { const s = sine(), h = sine(), n = noises(), lp = filter(); return make(half * 7, (t) => { const p = f * (1 + 1.5 * 2 ** (-t / 0.02)); return soft(s(p) * hit(0.003, half)(t) + 0.35 * h(p * 2.02) * hit(0.002, half * 0.45)(t) + click * lp(n(), 900) * hit(0.001, 0.012)(t), 1.6) }) }
/** Kilobits a second, and how it is made. What has only low tones needs less. */
export const samples: Record<string, [kbps: number, make: () => Float32Array | Float32Array[]]> = {
  lub: [48, () => thump(47, 0.115)],
  dub: [48, () => thump(60, 0.07, 0.35)],
  kick: [48, () => { const s = sine(), n = noises(), lp = filter(); return make(0.42, (t) => soft(s(50 * (1 + 3.6 * 2 ** (-t / 0.012))) * hit(0.001, 0.075)(t) + 0.35 * lp(n(), 2500) * hit(0.0005, 0.006)(t), 2.4)) }],
  snare: [56, () => { const s = sine(), n = noises(), f = filter(0.7); const x = make(0.4, (t) => { f(n(), 1500); return s(165 * (1 + 0.5 * 2 ** (-t / 0.01))) * 0.8 * hit(0.001, 0.05)(t) + (f.band + 0.4 * f.high) * hit(0.001, 0.05)(t) }), [l, r] = room(x, { long: 0.62, half: 0.6, wet: 0.7, dark: 0.3 }); for (const y of [l, r]) for (let i = 0; i < y.length; i++) if (i > 0.3 * RATE) y[i]! *= Math.exp(-(i / RATE - 0.3) * 24); return [l, r] }],
  hat: [48, () => { const n = noises(), f = filter(1); return make(0.09, (t) => { f(n(), 7600); return f.high * hit(0.001, 0.011)(t) }) }],
  bass: [40, () => { const a = saw(), b = saw(0.3), s = sine(), lp = filter(1.9), f = hz(40); return make(0.42, (t) => soft(lp(a(f) + 0.8 * b(f * 1.006), 170 + 1500 * 2 ** (-t / 0.045)) * 0.8 + 0.7 * s(f), 1.5) * hit(0.003, 0.085)(t)) }],
  strings: [56, () => [0, 1].map((side) => { const all = [-0.11, -0.04, 0.05, 0.12].map((d, i) => [hz(64 + d + side * 0.02), saw(luck(i * 5 + side * 3 + 1)())] as const), lp = filter(), hp = filter(); return make(6, (t) => { hp(lp(all.reduce((s, [f, o]) => s + o(f * (1 + 0.0016 * Math.sin(TAU * 5.2 * t))), 0) / 4, 700 + 900 * Math.sin(Math.PI * t / 6) ** 2), 200); return hp.high * swell(6, 1.3, 3)(t) }) })],
  box: [56, () => { const a = sine(), b = sine(), c = sine(), f = hz(76); return room(make(1.2, (t) => a(f) * hit(0.001, 0.16)(t) + 0.3 * b(f * 2.99) * hit(0.001, 0.05)(t) + 0.16 * c(f * 5.4) * hit(0.0005, 0.02)(t)), { long: 1.7, half: 0.35, wet: 0.35, dark: 0.35, size: 1.3 }) }],
  pluck: [48, () => { const a = saw(), b = saw(0.5), lp = filter(2.4), f = hz(64); return make(0.5, (t) => lp(a(f) + b(f * 1.005), 300 + 2600 * 2 ** (-t / 0.035)) * hit(0.002, 0.075)(t)) }],
  voice: [56, () => { const a = sine(), b = sine(), f = hz(76); return room(make(2.9, (t) => { const p = f * (1 - 0.055 * 2 ** (-t / 0.07)) * (1 + 0.009 * Math.min(1, t / 0.8) * Math.sin(TAU * 5.6 * t)); return (a(p) + 0.2 * b(p * 2)) * swell(2.9, 0.25, 1.2)(t) }), { long: 3.6, half: 0.5, wet: 0.5, dry: 0.7, dark: 0.5, size: 1.6 }) }],
  bell: [40, () => { const f = hz(40), all = [[1, 1, 1.4], [2, 0.8, 1.1], [2.4, 0.55, 0.8], [3, 0.4, 0.6], [4.07, 0.45, 0.45], [5.43, 0.25, 0.25], [6.8, 0.2, 0.14]].map(([m, g, h]) => [sine(), f * m!, g!, h!] as const); return room(make(4.5, (t) => all.reduce((s, [o, p, g, h]) => s + o(p) * g * 2 ** (-t / h), 0) * Math.min(1, t / 0.002)), { long: 5, half: 0.7, wet: 0.35, dark: 0.45, size: 1.7 }) }],
  wings: [56, () => { const n = noises(), f = filter(5); return room(make(0.7, (t) => { const k = Math.floor(t / 0.055), u = t - k * 0.055; f(n(), 2500 + 900 * Math.sin(k * 2.1)); return f.band * hit(0.004, 0.012)(u) * (1 - t / 0.75) }), { long: 1.4, half: 0.35, wet: 0.5, dark: 0.3, size: 1.4 }) }],
  wash: [32, () => [0, 1].map(() => { const n = noises(), f = filter(0.9), g = filter(0.7); return make(7, (t) => { const c = 220 + (800 - 220) * Math.sin(Math.PI * t / 7) ** 2; f(n(), c); return g(f.band, c * 1.5) * swell(7, 7 / 2, 7 / 2)(t) }) })],
  // Whoever is asleep
  snore: [32, () => { const n = noises(), f = filter(3), g = filter(1); return room(make(3.2, (t) => { const a = t < 1.45 ? swell(1.45, 1.0, 0.3)(t) * (0.62 + 0.38 * Math.sin(TAU * 21 * t)) : 0, u = t - 1.7, b = u > 0 && u < 1.45 ? swell(1.45, 0.2, 1.1)(u) * 0.55 : 0, x = n(); f(x, t < 1.6 ? 230 + 190 * t : 780 - 230 * u); g(x, 420); return f.band * (a + b) + g.low * a * 0.3 }), { long: 3.5, half: 0.25, wet: 0.3, dark: 0.7 }) }],
  // The four
  'pad-red': [48, () => room((() => { const a = sine(), b = sine(), n = noises(), lp = filter(), f = hz(52); return make(0.75, (t) => { const p = f * (1 + 0.55 * 2 ** (-t / 0.018)) * (1 + 0.035 * Math.sin(TAU * 9 * t) * 2 ** (-t / 0.2)); return soft(a(p) * hit(0.0015, 0.13)(t) + 0.4 * b(p * 1.51) * hit(0.001, 0.05)(t) + 0.5 * lp(n(), 2200) * hit(0.0005, 0.008)(t), 1.5) }) })(), { wet: 0.35, dark: 0.3, half: 0.22, long: 0.9 })[0]],
  'pad-white': [48, () => room((() => { const a = saw(), b = saw(0.4), lp = filter(1.1), f = hz(40); return make(0.6, (t) => { const p = f * (1 - 0.05 * 2 ** (-t / 0.015)), e = Math.min(1, t / 0.006) * (t < 0.16 ? 1 : 2 ** (-(t - 0.16) / 0.05)); return soft(lp(a(p) + 0.7 * b(p * 1.004), (260 + 1500 * 2 ** (-t / 0.05)) * 1.6) * e, 1.3) }) })(), { wet: 0.35, dark: 0.3, half: 0.22, long: 0.85 })[0]],
  'pad-germ': [48, () => room((() => { const a = sine(), b = sine(), f = hz(76); return make(0.42, (t) => { const p = f * (t < 0.07 ? 0.55 + 0.45 * Math.sin((t / 0.07) * Math.PI / 2) : 1 + 0.03 * Math.sin(TAU * 17 * t)); return (a(p + 40 * b(p * 0.5)) + 0.25 * b(p * 2)) * Math.min(1, t / 0.002) * (t < 0.1 ? 1 : 2 ** (-(t - 0.1) / 0.05)) }) })(), { wet: 0.35, dark: 0.3, half: 0.22, long: 0.75 })[0]],
  'pad-drop': [48, () => room((() => { const a = sine(), b = sine(), c = sine(), f = hz(76); return make(0.8, (t) => { const p = f * (1 - 0.22 * 2 ** (-t / 0.012)); return a(p) * hit(0.002, 0.12)(t) + 0.22 * b(p * 3.98) * hit(0.001, 0.12 * 0.25)(t) + 0.12 * c(p * 2) * hit(0.002, 0.12 * 0.6)(t) }) })(), { wet: 0.35, dark: 0.3, half: 0.3, long: 1 })[0]],
}
/**
 * Several of them as one, `beat` frames of 1/`fps` s to a beat, whose time goes as `time` says: after so many frames, where. That
 * is a record, so what goes slower is lower. Also says how loud that is, as all samples are made equally loud.
 */
export function record(notes: [beat: number, sample: string, gain: number, semitones: number][], frames: number, beat: number, fps: number, time: (frame: number) => number) {
  const channels = [0, 1].map(() => new Float32Array(Math.round((frames / fps) * RATE)))
  for (const [at, name, gain, high] of notes) {
    const from = sample(name).channels, rate = 2 ** (high / 12)
    channels.forEach((out, c) => {
      const x = from[c] ?? from[0]!
      for (let i = 0; i < out.length; i++) {
        const place = ((time((i / RATE) * fps) - at * beat) / fps) * rate * RATE, k = Math.floor(place)
        if (k >= 0 && k < x.length - 1) out[i]! += (x[k]! + (x[k + 1]! - x[k]!) * (place - k)) * gain
      }
    })
  }
  return { channels, loud: Math.max(...channels.map((x) => x.reduce((most, y) => Math.max(most, Math.abs(y)), 0))) / 0.9 }
}
export const sample = (name: string) => { const [kbps, make] = samples[name]!, it = make(); return { kbps, channels: finish(Array.isArray(it) ? it : [it]) } }
