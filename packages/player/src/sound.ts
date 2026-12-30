/**
 * Plays the sounds of animations. Loaded only by pages that have said something about sound.
 *
 * The worker says once what sounds when, and then only where the picture is when that is not where one would expect it.
 * In between, sounds follow the clock of the audio hardware, which is the only one that does not stutter. They are planned
 * some seconds ahead: far enough for a page that is busy, and not so far that thousands of them slow down the hardware.
 */
import type { Anchor, FromScore, Note } from './protocol.ts'
import type { PlayerOptions } from './types.ts'

/** Seconds that are planned, and how many are after a change of speed, when the next one may follow at once. */
const AHEAD = 8
const BRIEF = 0.5
/** So many sounds at most at a time, for files with an absurd number. */
const MOST = 1000
/** What begins with the picture is not cut off, but may be so many seconds late for a while. Nobody notices that. */
const LATE = 0.1
/** Beyond this it goes where it belongs at once. */
const JUMP = 0.12
/** How long before the first frame that one knows of the picture may have begun. */
const EARLY = 0.035
/** Seconds that sound and picture may be apart. Beyond this, sound gains or loses 1% until that is over. */
const APART = 0.008
/** And beyond this it is not even worth a try. */
const LOST = 0.5
const GAIN = 0.01
/** While the speed changes anyway nobody hears it if that is more, for about so many seconds. */
const MOST_GAIN = 0.02
const HURRY = 4
/** Nothing is cut off, which would click. Seconds. What begins in its middle takes a third of that. */
const FADE = 0.03
/** What is told to the hardware for a moment that is over comes at some other. */
const SOON = 0.01
/** How many comparisons of the two clocks count: those of the last 4 seconds. */
const READINGS = 16
/** If one differs from the others by so many seconds, somebody may have put on headphones. */
const STEP = 0.05
/** Audio hardware that runs costs power. */
const IDLE_MS = 1000

/** Frames that go by from a time on, by the clock of the context. Those of loops count on: nothing ever goes back. */
interface Line {
  frame: number
  time: number
  /** Frames of a second. */
  speed: number
}

/** Notes that go on with each other, which is one source. */
interface Playing {
  clip: Note[]
  /** Where in time the first frame of the file is, by the count of `Line`: later in each loop. */
  offset: number
  /** How much of that is because it came too late, in frames. */
  late: number
  source: AudioBufferSourceNode
  level: GainNode
  /** By the clock of the context, and the frame at which it ends. */
  start: number
  end: number
  /** The first of its notes that the hardware does not know yet. */
  next: number
}

/** One for the page: browsers allow only a few. */
let context: AudioContext | undefined
/** Browsers keep it silent until somebody has touched the page, and may complain about every try before that. */
let allowed = false
let tried = false
let idle: ReturnType<typeof setTimeout> | undefined
let reader: ReturnType<typeof setTimeout> | undefined
const sounds = new Set<Sound>()

export function open(it = new AudioContext()): AudioContext {
  if (context) {
    void it.close()
    return context
  }
  context = it
  it.onstatechange = () => {
    readings.length = 0
    if (it.state !== 'running') return
    allowed = true
    watch()
    sounds.forEach((sound) => sound.play())
  }
  for (const type of ['mousedown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(type, wake, { capture: true, passive: true })
  if (it.state === 'running') watch()
  wake()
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

/** Seconds from the clock of the page to that of the context, and how long the output takes, or 0 if nobody knows. */
const readings: [number, number][] = []
/** That, as far as it was ever known. Chrome has forgotten it for a moment after every pause. */
let latency = 0

/**
 * Compares the clocks. That of the context moves in steps, and is read late but never early, so the largest of some
 * readings is right within a millisecond, and a single one is up to 20 off. It is one for all players, which keeps them
 * together even where it is wrong.
 */
function read() {
  const { currentTime, outputLatency } = context!
  const now = performance.now()
  // Only Safari has no `outputLatency`, and only there the other is right. WebKit elsewhere answers times to come.
  const { contextTime = 0, performanceTime = 0 } = context!.getOutputTimestamp()
  const takes = outputLatency || (performanceTime < now ? currentTime - contextTime - (now - performanceTime) / 1000 : 0)
  readings.push([currentTime - now / 1000, takes > 0 && takes < 0.5 ? takes : 0])
  if (readings.length > READINGS) readings.shift()
}

/** Reads often at first and then now and then, as the clocks drift, and that of the hardware may even stand still for a moment. */
function watch() {
  clearTimeout(reader)
  if (context!.state !== 'running') return
  const few = readings.length < READINGS
  read()
  const [clock, takes] = readings.at(-1)!
  const best = delay() + latency
  const stood = best - clock > STEP
  // Then all of them are read anew, as this one may just have come late. Of the clock the best is still good, unless it stood still.
  if (!few && (stood || (takes && Math.abs(takes - latency) > STEP))) readings.splice(0, READINGS, ...(stood ? [] : [[best, 0] as [number, number]]))
  else if (!few || readings.length === READINGS) sounds.forEach((sound) => sound.check(few))
  reader = setTimeout(watch, readings.length < READINGS ? 8 : 250)
}

/** What to add to the clock of the page to get the time by that of the context at which something has to start to be heard then. */
function delay(): number {
  const known = readings.filter(([, takes]) => takes)
  if (known.length) latency = known.reduce((sum, [, takes]) => sum + takes, 0) / known.length
  return Math.max(...readings.map(([clock]) => clock)) - latency
}

/** When something has to start, by the clock of the context, to be heard at `time`, in milliseconds since 1970. */
function moment(time: number): number {
  if (!readings.length) read()
  return (time - performance.timeOrigin) / 1000 + delay()
}

const frameAt = ({ frame, time, speed }: Line, at: number) => frame + (at - time) * speed
const timeOf = ({ frame, time, speed }: Line, at: number) => time + (at - frame) / speed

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
  /** By when they begin. */
  #clips: Note[][] = []
  /** Frames of a second in the file. */
  #rate = 0
  #buffers: AudioBuffer[] = []
  #reversed: AudioBuffer[] = []
  /** Where the picture is, if it moves and is seen. Its frames are those of the file. */
  #anchor: Anchor | undefined
  /** What the first of its loops adds to those. */
  #offset = 0
  /** Where the sound is: now, and from when on it has made up for being late. Often both are the same. */
  #lines!: [Line, Line]
  /** Goes silent as a whole when the picture jumps. */
  #fader: GainNode | undefined
  /** What sounds or is about to, up to a frame. */
  #all: Playing[] = []
  #until = 0
  #timer: ReturnType<typeof setTimeout> | undefined

  /** `connect` hands the worker its end. */
  constructor(connect: (port: MessagePort) => void) {
    this.#connect = connect
  }

  get wanted() {
    return this.#on && (this.#voices.size > 0 || (!!this.#anchor && this.#clips.length > 0))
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
    if ('trigger' in message) return this.#trigger(message.trigger)
    if ('anchor' in message) {
      const before = this.#anchor
      const anchor = (this.#anchor = message.anchor)
      return anchor?.smooth && before && this.#fader ? this.#bend(before, BRIEF) : this.play()
    }
    if ('notes' in message) {
      const { notes, rate } = message
      this.#rate = rate
      // A state machine may show another animation, with others.
      this.#clips = []
      this.#events.clear()
      this.#buffers = []
      this.#reversed = []
      for (const note of notes) {
        if (message.events && note[3] === -1) this.#events.set(note[2], note)
        else if (note[1]) this.#clips.at(-1)!.push(note)
        else this.#clips.push([note])
      }
      this.#clips.sort(([a], [b]) => a![2] - b![2])
      return this.play()
    }
    const { file, data } = message
    const buffers = this.#buffers
    context!.decodeAudioData(data).then(
      (buffer) => {
        if (buffers !== this.#buffers) return
        buffers[file] = buffer
        for (const event of this.#waiting.splice(0)) this.#trigger(event)
        if (!this.#fader) return
        // As long as nothing is heard, the first sounds need not miss their beginning.
        if (this.#all.some(({ start }) => start < context!.currentTime)) this.#plan(this.#now(), file)
        else this.play()
      },
      (error) => console.warn(`bloddie: Sound was skipped: ${error.message}`),
    )
  }

  #events = new Map<number, Note>()
  #waiting: number[] = []
  #voices = new Set<AudioBufferSourceNode>()

  /** A machine may start the same recording again before it ends. */
  #trigger(event: number | null) {
    if (event === null) {
      this.#waiting.length = 0
      for (const voice of this.#voices) voice.stop()
      return
    }
    const note = this.#events.get(event)
    if (!this.#on || !note || !note[6] || this.#voices.size >= MOST) return
    const buffer = this.#buffers[note[0]]
    if (!buffer) {
      if (this.#waiting.length < MOST) this.#waiting.push(event)
      return
    }
    const source = new AudioBufferSourceNode(context!, { buffer })
    source.connect(new GainNode(context!, { gain: note[6] })).connect(this.#volume!)
    this.#voices.add(source)
    source.onended = () => { this.#voices.delete(source); wake() }
    wake()
    source.start()
  }

  /** Begins again where the picture is now, or goes there from where it is. */
  play(goes = false) {
    if (!this.#on) this.#trigger(null)
    if (this.#events.size && (!this.#clips.length || !this.#anchor && !this.#fader)) return wake()
    clearTimeout(this.#timer)
    if (this.#fader) {
      const { currentTime } = context!
      this.#fader.gain.setTargetAtTime(0, currentTime, FADE / 5)
      for (const { source } of this.#all) source.stop(currentTime + FADE)
      this.#fader = undefined
      this.#all = []
    }
    wake()
    if (!this.wanted || context!.state !== 'running') return
    this.#fader = new GainNode(context!)
    this.#fader.connect(this.#volume!)
    this.#offset = 0
    const { frame, from } = this.#anchor!
    const picture = this.#picture()
    const { speed } = picture
    const time = context!.currentTime + SOON
    let at = frameAt(picture, time)
    // What begins with the picture is heard from its beginning, which matters most of a sound.
    const missed = goes || at - frame > LOST * speed ? [] : this.#clips.filter(([note]) => note![2] >= Math.max(from, frame - EARLY * speed) && note![2] < at)
    if (missed[0] && at - frame < LATE * speed) at = missed[0][0]![2]
    else {
      this.#fader.gain.setValueAtTime(0, time)
      this.#fader.gain.linearRampToValueAtTime(1, time + FADE / 3)
    }
    this.#follow(picture, at, time)
    // If that is too late for all, it still is for one that is so short that little would be left of it, such as a drum.
    const open = at + (FADE / 3) * speed
    for (const clip of missed) {
      const [file, , begins, , place, rate] = clip[0]!
      const length = Math.min(clip.at(-1)![3] - begins, ((this.#buffers[file]?.duration ?? 0) - place) * this.#rate / Math.abs(rate))
      if (length < (at - begins) * 4) this.#start(clip, 0, open, open + length, open - begins)
    }
    this.#go(at, AHEAD)
  }

  /** Goes on with what sounds after the picture has changed its speed, or what comes next, but not its place. */
  #bend(before: Anchor, ahead: number) {
    const time = context!.currentTime + SOON
    const at = this.#now()
    const anchor = this.#anchor!
    const { from, to } = anchor
    if (before.left) {
      // It begins to count anew in the loop that the picture is in now.
      const length = before.to - before.from
      this.#offset += Math.round((at - frameAt(this.#picture(), time)) / length) * length
      // And sound, which is a little late, in the one before.
      if (at < this.#offset + from && before.from === from && before.to === to) {
        this.#offset -= length
        anchor.frame += length
        anchor.left++
      }
    }
    const picture = this.#picture()
    if (Math.abs(frameAt(picture, time) - at) > LOST * this.#unit()) return this.play()
    this.#follow(picture, at, time, before.speed === anchor.speed ? GAIN : MOST_GAIN)
    const length = anchor.left && to - from
    this.#all = this.#all.filter((it) => {
      const { clip, offset, late, source, level } = it
      const { gain } = level
      const lap = length && Math.round((offset - late - this.#offset) / length)
      it.end = Math.min(clip.at(-1)![3], lap < anchor.left ? to : Infinity) + offset
      // The hardware forgets what comes, but not on which way it is.
      gain.linearRampToValueAtTime(this.#level(it, at), time)
      gain.cancelScheduledValues(time + 1e-4)
      source.playbackRate.cancelScheduledValues(time)
      const goes = it.start <= time && it.end > at && lap >= 0 && lap <= anchor.left && Math.abs(offset - late - this.#offset - lap * length) < 0.01
      if (!goes) {
        gain.setTargetAtTime(0, time, FADE / 5)
        source.stop(it.start > time ? 0 : time + FADE)
        return
      }
      it.next = clip.findIndex(([, , , to]) => to + offset > at)
      source.stop(this.#timeOf(it.end))
      return true
    })
    this.#go(at, ahead)
  }

  /** Plans so many seconds from the frame `at` on, and more when half of that is over. */
  #go(at: number, ahead: number) {
    const { currentTime } = context!
    this.#until = this.#frameAt(currentTime + ahead)
    this.#all.forEach((it) => this.#steer(it, at))
    this.#plan(at)
    clearTimeout(this.#timer)
    this.#timer = setTimeout(() => this.#more(), Math.max(100, (this.#timeOf(this.#until) - currentTime) * 500))
  }

  #more() {
    const { currentTime } = context!
    const until = this.#until
    // The page was busy for longer than that.
    if (this.#frameAt(currentTime) > until) return this.play()
    this.#all = this.#all.filter(({ end }) => this.#timeOf(end) > currentTime)
    this.check() || this.#go(until, AHEAD)
  }

  /** Brings sound and picture together if they are apart, and answers whether they were. If only a little, that is some work and can wait. */
  check(precise = true): boolean {
    if (!this.#fader) return false
    const { currentTime } = context!
    const picture = frameAt(this.#picture(), currentTime)
    const apart = (frame: number, most: number) => Math.abs(picture - frame) > most * this.#unit()
    if (apart(this.#frameAt(currentTime), JUMP)) this.play(true)
    else if (precise && apart(frameAt(this.#lines[1], currentTime), APART)) this.#bend(this.#anchor!, AHEAD)
    else return false
    return true
  }

  /** The anchor by the clock of the context. */
  #picture(): Line {
    const { frame, time, speed } = this.#anchor!
    return { frame: frame + this.#offset, time: moment(time), speed: speed * 1000 }
  }

  /** From `time` on, when it is at the frame `at`, sound goes with `picture`. */
  #follow(picture: Line, at: number, time: number, most = GAIN) {
    const { speed } = picture
    const behind = frameAt(picture, time) - at
    const now = { frame: at, time, speed }
    this.#lines = [now, now]
    if (Math.abs(behind) < APART * this.#unit()) return
    const gain = Math.max(GAIN, Math.min(most, Math.abs(behind) / speed / HURRY))
    now.speed *= 1 + Math.sign(behind) * gain
    const meets = time + Math.abs(behind) / speed / gain
    this.#lines[1] = { frame: frameAt(picture, meets), time: meets, speed }
  }

  /** Frames that count as a second when sound and picture are compared. Nobody hears more just because it is slow. */
  #unit() {
    return Math.max(this.#anchor!.speed * 1000, this.#rate)
  }

  #line(late: boolean) {
    return this.#lines[+late]!
  }

  #frameAt(time: number) {
    return frameAt(this.#line(time >= this.#lines[1].time), time)
  }

  #timeOf(at: number) {
    return timeOf(this.#line(at >= this.#lines[1].frame), at)
  }

  #now() {
    return this.#frameAt(context!.currentTime + SOON)
  }

  /** Plans what is to be heard between the frame `at` and `#until`, or of that only one file. */
  #plan(at: number, only?: number) {
    const { from, to, left } = this.#anchor!
    const length = left && to - from
    for (let lap = length && Math.max(0, Math.floor((at - this.#offset - from) / length)); lap <= left; lap++) {
      const offset = this.#offset + lap * length
      if (lap && from + offset >= this.#until) return
      for (const clip of this.#clips) {
        // In a loop, what has begun before it is heard from its first frame on.
        const begins = Math.max(clip[0]![2], lap ? from : -Infinity) + offset
        const ends = Math.min(clip.at(-1)![3], lap < left ? to : Infinity) + offset
        if (begins >= this.#until) break
        if (ends <= at || begins >= ends || (only ?? clip[0]![0]) !== clip[0]![0]) continue
        if (this.#all.some((it) => it.clip === clip && Math.abs(it.offset - it.late - offset) < 0.01)) continue
        if (this.#all.length >= MOST) return void (this.#until = begins)
        this.#start(clip, offset, Math.max(begins, at), ends)
      }
    }
  }

  #start(clip: Note[], offset: number, at: number, end: number, late = 0) {
    offset += late
    const next = clip.findIndex(([, , , to]) => to + offset > at)
    const [file, , from, , place, rate] = clip[next]!
    let buffer = this.#buffers[file]
    if (!buffer) return
    if (rate < 0) buffer = this.#reversed[file] ??= backwards(buffer)
    const playbackRate = this.#pace(rate, at)
    const source = new AudioBufferSourceNode(context!, { buffer, playbackRate })
    const level = new GainNode(context!)
    source.connect(level).connect(this.#fader!)
    const start = this.#timeOf(at)
    const there = place + (rate * (at - offset - from)) / this.#rate
    const skipped = rate < 0 ? buffer.duration - there : there
    // Backwards, one can start after the end of the sound.
    source.start(start + Math.max(0, -skipped / playbackRate), Math.max(0, skipped))
    source.stop(this.#timeOf(end))
    const it = { clip, offset, late, source, level, start, end, next }
    this.#all.push(it)
    this.#steer(it, at)
  }

  /** How fast the hardware has to play, at a frame. */
  #pace(rate: number, at: number) {
    return (Math.abs(rate) * this.#line(at >= this.#lines[1].frame).speed) / this.#rate
  }

  #level({ clip, offset }: Playing, at: number) {
    const [, , from, to, , , gain, gainTo] = clip.find(([, , , to]) => to + offset >= at) ?? clip.at(-1)!
    return gain + (gainTo - gain) * Math.min(1, Math.max(0, (at - offset - from) / (to - from)))
  }

  /** Tells the hardware about the notes of a source up to `#until`, from `at` on. */
  #steer(it: Playing, at: number) {
    const { clip, offset, source, level, end } = it
    const { gain } = level
    const { frame: meets } = this.#lines[1]
    for (; it.next < clip.length; it.next++) {
      const [, , from, to, , rate, loud, louder] = clip[it.next]!
      const begins = Math.max(from + offset, at)
      const ends = Math.min(to + offset, end)
      if (begins >= this.#until || begins >= ends) return
      const loudAt = (at: number) => loud + ((louder - loud) * (at - offset - from)) / (to - from)
      source.playbackRate.setValueAtTime(this.#pace(rate, begins), this.#timeOf(begins))
      if (begins < meets && meets < ends) source.playbackRate.setValueAtTime(this.#pace(rate, meets), this.#timeOf(meets))
      gain.setValueAtTime(loudAt(begins), this.#timeOf(begins))
      gain.linearRampToValueAtTime(loudAt(ends), this.#timeOf(ends))
    }
  }
}
