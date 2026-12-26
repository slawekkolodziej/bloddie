/** Sound for tests, also those of other packages: a file whose pitch tells the place in it, and an ear for what a page plays. */
import { crc32 } from 'node:zlib'

declare global {
  interface Window {
    /** What comes out of the page now: how loud, and the pitch in Hz. */
    heard(): { level: number; pitch: number }
    /** All that came out of the page since the last call of `record`, sample by sample, and by the clock of the context when it began. */
    taped(): { wave: Float32Array; rate: number; start: number }
    /** Begins to record, and answers once it does. */
    record(): Promise<void>
    /** How many sounds the page has given to the hardware, and how many of them are neither over nor stopped. */
    given: { all: number; open: number }
    /** Where the picture was last, in seconds, and when. */
    shown: { at: number; time: number }
  }
}

/** Seconds of the sound. Its pitch rises by 400 Hz in each, so that tells where one is in it. */
const LENGTH = 4
export const chirp = (length = LENGTH) => wave(length, (t) => 0.49 * Math.sin(2 * Math.PI * (400 * t + 200 * t * t)))

function wave(length: number, at: (seconds: number) => number) {
  const rate = 16_000
  const wav = Buffer.alloc(44 + Math.round(length * rate) * 2)
  wav.write('RIFF')
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(wav.length - 44, 40)
  for (let i = 0; i * 2 + 44 < wav.length; i++) wav.writeInt16LE(Math.round(32_000 * at(i / rate)), 44 + i * 2)
  return wav
}
const uri = (wav: Buffer) => 'data:audio/wav;base64,' + wav.toString('base64')
export const embedded = uri(chirp())
/** A tone that goes on evenly when it begins again after whole seconds, but not where it goes through 0. */
export const tone = (length: number, hertz = 440) => uri(wave(length, (t) => 0.5 * Math.sin(2 * Math.PI * hertz * t + 1)))
/** Something as short as a drum, loudest at once. */
export const tick = () => uri(wave(0.05, (t) => 0.8 * Math.cos(2 * Math.PI * 1000 * t) * Math.exp(-t * 120)))

/** An animation of 4 seconds at 60 fps with these sound layers. */
export const sounding = (p = embedded, ...layers: object[]) => ({
  v: '5.7.0', w: 100, h: 100, ip: 0, op: 240, fr: 60,
  assets: [{ id: 'a', u: '', p, e: +p.startsWith('data:') }],
  layers: (layers.length ? layers : [{}]).map((it) => ({ ty: 6, refId: 'a', ip: 0, op: 240, st: 0, sr: 1, ...it })),
})

/** An archive of files that are not compressed. */
export function zip(files: Record<string, string | Buffer>) {
  const parts: Buffer[] = []
  const list: Buffer[] = []
  let at = 0
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content as string)
    const about = Buffer.alloc(26)
    about.writeUInt16LE(20)
    about.writeUInt32LE(crc32(data), 10)
    about.writeUInt32LE(data.length, 14)
    about.writeUInt32LE(data.length, 18)
    about.writeUInt16LE(name.length, 22)
    const where = Buffer.alloc(14)
    where.writeUInt32LE(at, 10)
    list.push(Buffer.from('PK\x01\x02\x14\0'), about, where, Buffer.from(name))
    const part = Buffer.concat([Buffer.from('PK\x03\x04'), about, Buffer.from(name), data])
    parts.push(part)
    at += part.length
  }
  const directory = Buffer.concat(list)
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06')
  end.writeUInt16LE(parts.length, 8)
  end.writeUInt16LE(parts.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(at, 16)
  return Buffer.concat([...parts, directory, end])
}

/** Puts an ear in front of the loudspeaker. */
export function listen() {
  const { connect } = AudioNode.prototype
  let ear: AnalyserNode | undefined
  AudioNode.prototype.connect = function (this: AudioNode, ...args: any[]) {
    const [to] = args
    if (to === this.context.destination) {
      ear ??= new AnalyserNode(this.context, { fftSize: 4096 })
      connect.call(this, ear as any)
    }
    return (connect as any).apply(this, args)
  } as any
  window.heard = () => {
    if (!ear || ear.context.state !== 'running') return { level: 0, pitch: 0 }
    const wave = new Float32Array(4096)
    ear.getFloatTimeDomainData(wave)
    // Whole waves, from the first to the last time that it goes up through 0.
    const ups: number[] = []
    for (let i = 1; i < wave.length; i++) if (wave[i - 1]! < 0 && wave[i]! >= 0) ups.push(i - wave[i]! / (wave[i]! - wave[i - 1]!))
    return {
      level: Math.max(...wave.map(Math.abs)),
      pitch: ups.length > 2 ? ((ups.length - 1) * ear.context.sampleRate) / (ups.at(-1)! - ups[0]!) : 0,
    }
  }
}

/** Like `listen`, but it hears every sample, also while the page is busy: the recorder runs in the thread of the audio. */
export function tape() {
  const { connect } = AudioNode.prototype
  const { start, stop } = AudioBufferSourceNode.prototype
  const inputs: AudioNode[] = []
  let parts: Float32Array[] = []
  let first = 0
  let recorder: AudioWorkletNode | undefined
  let rate = 0
  AudioNode.prototype.connect = function (this: AudioNode, ...args: any[]) {
    if (args[0] === this.context.destination) {
      inputs.push(this)
      if (recorder) connect.call(this, recorder as any)
    }
    return (connect as any).apply(this, args)
  } as any
  const alive = new Set<AudioBufferSourceNode>()
  window.given = { all: 0, get open() { return alive.size } }
  AudioBufferSourceNode.prototype.start = function (...args) {
    window.given.all++
    alive.add(this)
    this.addEventListener('ended', () => alive.delete(this))
    return start.apply(this, args)
  }
  AudioBufferSourceNode.prototype.stop = function (when) {
    if (when === 0) alive.delete(this)
    return stop.call(this, when)
  }
  window.record = async () => {
    const context = inputs[0]!.context as AudioContext
    rate = context.sampleRate
    if (!recorder) {
      const code = `registerProcessor('tape', class extends AudioWorkletProcessor {
        all = new Float32Array(1024); at = 0
        process([[input]]) {
          if (input) this.all.set(input, this.at); else this.all.fill(0, this.at, this.at + 128)
          this.at += 128
          if (this.at === 1024) { this.port.postMessage([this.all, currentFrame - 896]); this.at = 0 }
          return true
        }
      })`
      await context.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })))
      recorder = new AudioWorkletNode(context, 'tape', { channelCount: 1, channelCountMode: 'explicit' })
      connect.call(recorder, context.destination as any)
      for (const input of inputs) connect.call(input, recorder as any)
    }
    await new Promise<void>((done) => {
      parts = []
      recorder!.port.onmessage = ({ data }) => {
        if (!parts.length) first = data[1]
        parts.push(data[0])
        done()
      }
    })
  }
  window.taped = () => {
    const wave = new Float32Array(parts.length * 1024)
    parts.forEach((part, i) => wave.set(part, i * 1024))
    return { wave, rate, start: first / rate }
  }
}
