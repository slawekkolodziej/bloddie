/**
 * How the drop in the name sounds when somebody pushes it. This is no Lottie file, as one with sound takes all of the player,
 * and these are three tones. It also has the one context for all sounds of the visit: on a phone each of them is locked until
 * a finger goes up, and who holds the drop until it bursts still has it down when the inside begins to play.
 */
import { HELD } from '../../animations/mark-times.ts'

/** It jumps on the ground of the song: E, G and B, for each height one. And so many frames after it was let go it is in the air. */
const LEAPS = [[330, 0.45, 8], [392, 0.65, 6], [494, 0.85, 6]] as const
/** A finger may only want to scroll. Browsers know that within so many seconds. */
const FINGER = 0.08
/** What is told to the hardware takes so many milliseconds at most, or it is too late for what it was for. */
const PROMPT = 250

let context: AudioContext | undefined, quiet = false, inside = false, late = 0, rest = 0, until = 0, turn = 0
/** What sounds because it is held. */
let held: { door: GainNode; all: OscillatorNode[] } | undefined

let open: () => void
const ready = new Promise<void>((done) => (open = done))

const audio = () => (context ??= new AudioContext())
/** Nothing sounds any more after so many seconds, and hardware that runs costs power. */
const settle = (seconds: number) => {
  const now = performance.now()
  until = Math.max(until, now + seconds * 1000)
  clearTimeout(rest)
  if (!inside) rest = setTimeout(() => context?.suspend(), until - now) as unknown as number
}
/** Now or never. It takes a moment until the hardware runs again. */
const play = (tones: (at: number, it: AudioContext) => void) => {
  const it = context, mine = ++turn, asked = performance.now()
  if (it && !quiet) it.resume().then(() => { if (mine === turn && performance.now() - asked < PROMPT) tones(it.currentTime, it) }, () => {})
}
/** One that goes up at once and dies away. */
const tone = (it: AudioContext, to: AudioNode, at: number, long: number, loud: number, pitches: [after: number, hz: number][]) => {
  const source = new OscillatorNode(it, { type: 'triangle' }), level = new GainNode(it, { gain: 0 })
  pitches.forEach(([after, hz], i) => source.frequency[i ? 'exponentialRampToValueAtTime' : 'setValueAtTime'](hz, at + after))
  level.gain.setValueAtTime(0, at)
  level.gain.linearRampToValueAtTime(loud, at + 0.012)
  level.gain.exponentialRampToValueAtTime(0.001, at + long)
  source.connect(level).connect(to)
  source.start(at)
  source.stop(at + long)
  return source
}
/** Makes a tone tremble, so many times a second and by so many cents. */
const tremble = (it: AudioContext, source: OscillatorNode, frequency: number, gain: number) => {
  const by = new OscillatorNode(it, { frequency }), depth = new GainNode(it, { gain })
  by.connect(depth).connect(source.detune)
  by.start()
  source.onended = () => by.stop()
  return { frequency: by.frequency, depth: depth.gain }
}
const stop = (seconds: number) => {
  turn++
  if (!held) return
  const { currentTime } = context!
  held.door.gain.setTargetAtTime(0, currentTime, seconds / 4)
  for (const it of held.all) it.stop(currentTime + seconds)
  held = undefined
}

export const voice = {
  /** As soon as sound is allowed, which it stays. Nobody gets in before that, as half of what is in there is to be heard. */
  ready,
  /** With this every browser allows it, so who still hears nothing has nothing to hear it with, and gets in all the same. */
  tapped: () => open(),
  /**
   * Has to run in the event itself. That is one with which browsers allow sound: a mouse or a key that goes down, or a finger
   * that goes up. When that comes down it can only go on with what was allowed before.
   */
  wake(counts: boolean, finger = false) {
    late = finger ? FINGER : 0
    if (quiet || !(context || counts)) return
    audio().resume().then(() => { if (context!.state === 'running') open() }, () => {})
    settle(1.5)
  },
  /** Somebody squeezes it, and the longer the more it takes. */
  push() {
    play((now, it) => {
      clearTimeout(rest)
      // Nobody may touch what changes on a curve, so it is closed behind that.
      const door = new GainNode(it), at = now + late
      door.connect(it.destination)
      const squeak = tone(it, door, at, 0.17, 0.11, [[0, 494], [0.05, 659], [0.15, 523]])
      const source = new OscillatorNode(it, { type: 'sawtooth' }), level = new GainNode(it, { gain: 0 }), soft = new BiquadFilterNode(it, { frequency: 900 })
      // From one E up to the B that wants to go to the next: as in inside-sound.ts, which goes on with it.
      const way = Array.from({ length: 65 }, (_, i) => (i / 64) ** 2)
      source.frequency.setValueCurveAtTime(way.map((k) => 82.4 * 3 ** k), at, HELD / 60)
      level.gain.setValueCurveAtTime(way.map((k) => 0.14 * Math.sqrt(k)), at, HELD / 60)
      tremble(it, source, 6, 18)
      source.connect(soft).connect(level).connect(door)
      source.start(at)
      held = { door, all: [source, squeak] }
    })
  },
  /** It lets go of everything: 0, 1 or 2 is how high it jumps. */
  jump(how: number) {
    stop(0.06)
    play((now, it) => {
      const [hz, long, frames] = LEAPS[how]!, at = now + frames / 60
      const spring = tremble(it, tone(it, it.destination, at, long, 0.2, [[0, hz / 2], [0.05, hz]]), 9, 260)
      spring.frequency.linearRampToValueAtTime(20, at + long)
      spring.depth.setTargetAtTime(0, at, long / 4)
      settle(long + 0.5)
    })
  },
  /** It was not meant, or somebody else goes on with it. */
  stop(seconds = 0.03) {
    stop(seconds)
    settle(seconds + 0.5)
  },
  /** What the inside plays with, and whether it does, which decides for both. */
  audio,
  get quiet() { return quiet },
  set quiet(is) { quiet = is },
  /** Somebody is inside, who takes care of the hardware. */
  set inside(is: boolean) {
    inside = is
    clearTimeout(rest)
    if (is || !context) return
    context.onstatechange = null
    settle(0.5)
  },
}
export type Voice = typeof voice
