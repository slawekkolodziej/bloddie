/**
 * Plays the sounds of animations. Loaded only by pages that have said something about sound.
 *
 * The worker says once what sounds when, and then only where the picture is when that is not where one would expect it.
 * In between, sounds follow the clock of the audio hardware, which is the only one that does not stutter.
 */
import type { Anchor, FromScore, Note } from './protocol.ts'
import type { PlayerOptions } from './types.ts'

/** What comes too late by less than this, in seconds, still starts from its beginning, which is what one hears most. */
const LATE = 0.1
/** Nothing is cut off, which would click. Seconds. */
const FADE = 0.03
/** Audio hardware that runs costs power. */
const IDLE_MS = 1000

/** One for the page: browsers allow only a few. */
let context: AudioContext | undefined
/** Browsers keep it silent until somebody has touched the page, and may complain about every try before that. */
let allowed = false
let tried = false
let idle: ReturnType<typeof setTimeout> | undefined
const sounds = new Set<Sound>()

function open(): AudioContext {
  const it = new AudioContext()
  it.onstatechange = () => {
    if (it.state !== 'running') return
    allowed = true
    sounds.forEach((sound) => sound.play())
  }
  for (const type of ['mousedown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(type, wake, { capture: true, passive: true })
  return it
}

/** Starts the hardware for those that should be heard now. The first time that takes a touch, which may come before. */
function wake() {
  clearTimeout(idle)
  const wanted = [...sounds].some((sound) => sound.wanted)
  if (context!.state !== 'running' && (allowed ? wanted : !tried || navigator.userActivation?.hasBeenActive !== false)) {
    tried = true
    context!.resume().catch(() => {})
  }
  if (!wanted) idle = setTimeout(() => context!.suspend(), IDLE_MS)
}

/** When something has to start, by the clock of the context, to be heard at `time`, in milliseconds since 1970. */
function moment(time: number): number {
  const { currentTime, outputLatency } = context!
  const now = performance.now()
  // Only Safari has no `outputLatency`, and only there the other is right. WebKit elsewhere answers times to come.
  const { contextTime = 0, performanceTime = 0 } = context!.getOutputTimestamp()
  const latency = outputLatency || (performanceTime < now ? currentTime - contextTime - (now - performanceTime) / 1000 : 0)
  return currentTime + (time - performance.timeOrigin - now) / 1000 - (latency > 0 && latency < 0.5 ? latency : 0)
}

function backwards(buffer: AudioBuffer): AudioBuffer {
  const { numberOfChannels, length, sampleRate } = buffer
  const it = new AudioBuffer({ numberOfChannels, length, sampleRate })
  for (let i = 0; i < numberOfChannels; i++) it.copyToChannel(buffer.getChannelData(i).slice().reverse(), i)
  return it
}

/** The sounds of one player. */
export class Sound {
  #connect: (port: MessagePort) => void
  #port: MessagePort | undefined
  #volume: GainNode | undefined
  #on = false
  /** Notes that go on with each other. */
  #clips: Note[][] = []
  /** Frames of a second in the file. */
  #rate = 0
  #buffers: AudioBuffer[] = []
  #reversed: AudioBuffer[] = []
  /** Where the picture is, if it moves and is seen. */
  #anchor: Anchor | undefined
  /** What sounds now or is about to. */
  #take: { fader: GainNode; sources: AudioBufferSourceNode[] } | undefined

  /** `connect` hands the worker its end. */
  constructor(connect: (port: MessagePort) => void) {
    this.#connect = connect
  }

  get wanted() {
    return this.#on && !!this.#anchor && this.#clips.length > 0
  }

  /** Has to run in the event of a click, for browsers that allow sound only then. */
  set({ sound = false, volume = 1 }: Pick<PlayerOptions, 'sound' | 'volume'>) {
    volume = Math.min(1, Math.max(0, volume)) || 0
    if (sound && !this.#port) {
      context ??= open()
      sounds.add(this)
      this.#volume = new GainNode(context, { gain: volume })
      this.#volume.connect(context.destination)
      const { port1, port2 } = new MessageChannel()
      port1.onmessage = ({ data }: MessageEvent<FromScore>) => this.#receive(data)
      this.#port = port1
      this.#connect(port2)
    }
    this.#volume?.gain.setTargetAtTime(volume, context!.currentTime, FADE / 3)
    if (sound === this.#on) return
    this.#on = sound
    this.play()
  }

  close() {
    this.#on = false
    sounds.delete(this)
    if (this.#port) this.play()
    this.#port?.postMessage(0)
    this.#port?.close()
  }

  #receive(message: FromScore) {
    if ('anchor' in message) {
      this.#anchor = message.anchor
      return this.play()
    }
    if ('notes' in message) {
      const { notes, rate } = message
      this.#rate = rate
      // A state machine may show another animation, with others.
      this.#clips = []
      this.#buffers = []
      this.#reversed = []
      for (const note of notes) {
        if (note[1]) this.#clips.at(-1)!.push(note)
        else this.#clips.push([note])
      }
      return this.play()
    }
    const { file, data } = message
    const buffers = this.#buffers
    context!.decodeAudioData(data).then(
      (buffer) => {
        buffers[file] = buffer
        if (buffers === this.#buffers) this.#start(file)
      },
      (error) => console.warn(`bloddie: Sound was skipped: ${error.message}`),
    )
  }

  /** Begins again where the picture is now. */
  play() {
    if (this.#take) {
      const { fader, sources } = this.#take
      const { currentTime } = context!
      fader.gain.setTargetAtTime(0, currentTime, FADE / 5)
      for (const source of sources) source.stop(currentTime + FADE)
      this.#take = undefined
    }
    wake()
    if (!this.wanted || context!.state !== 'running') return
    const fader = new GainNode(context!)
    fader.connect(this.#volume!)
    this.#take = { fader, sources: [] }
    this.#buffers.forEach((_, file) => this.#start(file))
  }

  /** Plans everything there is to hear of a file. */
  #start(file: number) {
    if (this.#take) for (const clip of this.#clips) if (clip[0]![0] === file) this.#plan(clip, this.#buffers[file]!)
  }

  #plan(clip: Note[], buffer: AudioBuffer) {
    const { frame, time, speed } = this.#anchor!
    const { fader, sources } = this.#take!
    const zero = moment(time)
    const when = (at: number) => zero + (at - frame) / speed / 1000 + shift
    const soon = context!.currentTime + 0.005
    const [first] = clip as [Note]
    let shift = 0
    let begin = first[2]
    const late = soon - when(begin)
    if (late > LATE) begin = frame + (soon - zero) * speed * 1000
    else if (late > 0) shift = late
    const rest = clip.filter(([, , , to]) => to > begin)
    if (!rest.length) return
    if (first[5] < 0) buffer = this.#reversed[first[0]] ??= backwards(buffer)
    const source = new AudioBufferSourceNode(context!, { buffer })
    const level = new GainNode(context!)
    source.connect(level).connect(fader)
    sources.push(source)
    rest.forEach(([, , from, to, at, rate, gain, gainTo], i) => {
      const start = Math.max(from, begin)
      const part = (start - from) / (to - from)
      const pace = (Math.abs(rate) * speed * 1000) / this.#rate
      const place = at + (rate * (start - from)) / this.#rate
      const offset = rate < 0 ? buffer.duration - place : place
      source.playbackRate.setValueAtTime(pace, when(start))
      level.gain.setValueAtTime(gain + (gainTo - gain) * part, when(start))
      level.gain.linearRampToValueAtTime(gainTo, when(to))
      // Backwards, one can start after the end of the sound.
      if (!i) source.start(when(start) + Math.max(0, -offset / pace), Math.max(0, offset))
      if (i === rest.length - 1) source.stop(when(to))
    })
  }
}
