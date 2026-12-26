/**
 * The song inside of the drop, "the castle at night", as a tracker would have it: which sample when, how loud and how high.
 * Beats count from 0, four to a bar. Its parts last 4, 8, 12 and 20 bars, so all of them meet again only after 120.
 */
import { luck } from './castle-sound.ts'

export type Note = [beat: number, sample: string, gain: number, semitones: number]
type Put = (sample: string, beat: number, gain: number, semitones?: number) => void
export const BARS = 120
/** The calm version: bars 4 to 19 repeat, so that they follow the same chords. */
export const NIGHT = 20, AGAIN = 4

function song(bars: number, parts: [every: number, play: (put: Put, bar: number) => void, rests?: [from: number, to: number][]][]): Note[] {
  const notes: Note[] = [], beats = bars * 4
  for (const [every, play, rests = []] of parts) for (let bar = 0; bar < bars; bar++) {
    if (rests.some(([from, to]) => bar >= from && bar < to)) continue
    play((sample, beat, gain, semitones = 0) => { const at = bar * 4 + beat; if (gain > 0.004 && at < beats) notes.push([at, sample, gain, semitones]) }, bar % every)
  }
  return notes.sort((a, b) => a[0] - b[0])
}
/** Over several bars: beat, half tones, loudness. */
const melody = (notes: [number, number, number?][], sample: string, gain: number) => (put: Put, bar: number) => { for (const [beat, high, loud = 1] of notes) if (Math.floor(beat / 4) === bar) put(sample, beat % 4, gain * loud, high) }

// Eight bars in E minor: Em Em C C Am Am Em B. Half tones from E.
const root = [0, 0, -4, -4, -7, -7, 0, -5], third = [3, 3, 4, 4, 3, 3, 3, 4]
const chords = [[-5, 0, 3], [-5, 0, 3], [-4, 0, 3], [-4, 0, 3], [-7, 0, -4], [-7, 0, -4], [-5, 0, 3], [-5, -1, 2]]
export const CHORD = [0, 0, 1, 1, 2, 2, 0, 3]

const any = luck(37)
export const awake = song(BARS, [
  // Bass
  [8, (put, bar) => { for (let i = 0; i < 8; i++) put('bass', i / 2, (i % 2 ? 0.34 : 0.22) * (0.94 + any() * 0.12), root[bar]! + ((i === 7 && bar % 2) || i === 3 ? 12 : 0)) }, [[0, 2], [56, 60]]],
  [8, (put, bar) => { if (bar % 2 === 0 || bar >= 6) for (const n of chords[bar]!) put('strings', 0, 0.13, n) }],
  // Drums
  [4, (put, bar) => { put('kick', 0, 0.6); if (bar % 2) put('kick', 1.75, 0.42); put('kick', 2.5, 0.36) }, [[0, 4], [56, 60], [96, 98]]],
  [12, (put, bar) => { put('snare', 2, 0.3); if (bar === 11) { put('snare', 3.5, 0.16); put('snare', 3.75, 0.2) } }, [[0, 4], [40, 44], [56, 60]]],
  [4, (put) => { for (let i = 0; i < 16; i++) if (i % 4) put('hat', i / 4, (i % 4 === 2 ? 0.17 : 0.08) * (0.8 + any() * 0.4)) }, [[0, 6], [40, 48], [56, 62], [100, 104]]],
  // Arpeggio
  [8, (put, bar) => { const t = 12 + third[bar]!, tones = [0, 7, 12, t, 19, t, 12, 7]; for (let i = 0; i < 16; i++) if ((i * 5 + bar) % 8 !== 3) put('pluck', i / 4, 0.14 * (i % 4 ? 0.75 : 1), root[bar]! + tones[i % 8]!) }, [[0, 8], [24, 40], [56, 64], [84, 96]]],
  // Somebody who has lived there for some centuries
  [20, melody([[0, 0], [6, 2, 0.8], [8, -5], [20, 7, 0.8], [24, 5, 0.8], [28, 2], [44, 0], [46, 2, 0.8], [48, 7, 0.9], [60, 12, 0.5], [66, 7, 0.8], [72, 5], [76, 2]], 'ghost', 0.13), [[0, 20], [72, 80]]],
  [12, (put, bar) => { if (!bar) put('bell', 0, 0.3) }],
  [20, (put, bar) => { if (bar === 7) put('bats', 2, 0.12); if (bar === 15) { put('bats', 1, 0.08); put('bats', 3, 0.11, 3) } }],
])
export const asleep = song(NIGHT, [
  [2, (put) => { for (const b of [0, 2]) { put('lub', b, 0.42); put('dub', b + 0.24, 0.26) } }],
  [8, (put, bar) => { for (const n of chords[bar]!) put('strings', 0, 0.11, n) }],
  // A music box
  [8, (put, bar) => { (bar % 2 ? [12, 7, third[bar]!, 7] : [0, 7, 12, 7]).forEach((n, i) => put('box', i, 0.13 - i * 0.015, root[bar]! + n)) }],
  [8, (put, bar) => { if (bar % 2 === 0 || bar === 7) put('bell', 0, 0.12, root[bar]!) }],
  [2, (put, bar) => put('snore', 0.5, bar ? 0.16 : 0.2)],
  [12, (put, bar) => { if (bar % 3 === 1) put('wash', 0, 0.09) }],
  [20, (put, bar) => { if (bar === 11) put('bats', 2, 0.05) }],
])
/** So that both are as loud as each other should be. */
export const LEVEL = { awake: 0.738 * 0.82, asleep: 1.122 * 0.82 }

/**
 * The four as an instrument: which sample, how loud, and for each of the chords three notes out of it, which they play in turn.
 * All of these fit what the song does then, awake and asleep.
 */
export const pads = {
  red: { sample: 'pad-red', gain: 0.41, notes: [[0, -5, 0], [-4, 0, -4], [-7, 0, -7], [-5, 2, -5]] },
  white: { sample: 'pad-white', gain: 0.345, notes: [[0, 7, 0], [-4, 3, -4], [5, 0, 5], [7, 2, 7]] },
  germ: { sample: 'pad-germ', gain: 0.215, notes: [[0, -5, 3], [0, 3, -4], [0, 5, -4], [-1, 2, -5]] },
  drop: { sample: 'pad-drop', gain: 0.33, notes: [[0, 7, 3], [3, 0, 8], [5, 0, 8], [7, 2, 11]] },
}
