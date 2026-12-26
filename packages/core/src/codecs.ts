/** Reads and writes images, with the codecs of jSquash as they are. */
import { start as compiler, type Step } from './convert.ts'
import jpeg from '@jsquash/jpeg/codec/dec/mozjpeg_dec.js'
import { decode as png, initSync } from '@jsquash/png/codec/pkg/squoosh_png.js'
import unwebp from '@jsquash/webp/codec/dec/webp_dec.js'
import webp from '@jsquash/webp/codec/enc/webp_enc_simd.js'

/** `webp` loses nothing, so `quality` is for the others. `half`: colors at half the size, which takes half the memory. */
export interface Job {
  data: Uint8Array
  to: 'webp' | 'avif' | 'lossy-webp'
  quality: number
  half: boolean
  /** Effects that the colors go through first. */
  steps?: Step[]
  /** At most so many pixels wide, as whichever of both is smaller, and rough: for a picture that is there for a moment. */
  width?: number
}

// What the decoders give back. Node has none.
globalThis.ImageData ??= class {
  constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {}
} as unknown as typeof ImageData

const LOSSLESS = {
  quality: 75, method: 4, lossless: 1, alpha_quality: 100, near_lossless: 100, exact: 0,
  // What libwebp has by itself, but the binding wants to hear.
  target_size: 0, target_PSNR: 0, sns_strength: 50, filter_strength: 60, filter_sharpness: 0, filter_type: 1, partitions: 0, segments: 4, pass: 1, show_compressed: 0,
  preprocessing: 0, autofilter: 0, partition_limit: 0, alpha_compression: 1, alpha_filtering: 1, image_hint: 0, emulate_jpeg_size: 0, thread_level: 0, low_memory: 0,
  use_delta_palette: 0, use_sharp_yuv: 0,
}
/** Speed 8 takes a quarter of the time of 6, for 6% more bytes. Transparency hardly loses anything at 90, and nothing at 100 for a tenth more. */
const LOSSY = { speed: 8, qualityAlpha: 90, denoiseLevel: 0, tileColsLog2: 0, tileRowsLog2: 0, chromaDeltaQ: false, sharpness: 0, tune: 0, enableSharpYUV: false, bitDepth: 8 }

/** What every player of Lottie files can read. It looks like AVIF of a quality 10 lower. */
const LOSSY_WEBP = { ...LOSSLESS, lossless: 0, alpha_quality: 90 }

/** For a picture that is there for a moment. Edges of transparency need more than colors. */
const ROUGH = { ...LOSSY, quality: 35, qualityAlpha: 60, subsample: 1 }

/** The mean of all that comes together in a pixel, so nothing gets lost. */
function scaled({ data, width, height }: ImageData, to: number): ImageData {
  if (to >= width) return { data, width, height } as ImageData
  const [w, h] = [to, Math.max(1, Math.round((height * to) / width))]
  const sums = new Float64Array(w * h * 5)
  for (let y = 0, from = 0; y < height; y++) {
    const row = Math.min(h - 1, Math.floor((y * h) / height)) * w
    for (let x = 0; x < width; x++, from += 4) {
      const at = (row + Math.floor((x * w) / width)) * 5
      const alpha = data[from + 3]!
      for (let i = 0; i < 3; i++) sums[at + i]! += data[from + i]! * alpha
      sums[at + 3]! += alpha
      sums[at + 4]!++
    }
  }
  const small = new Uint8ClampedArray(w * h * 4)
  for (let at = 0, i = 0; i < small.length; at += 5, i += 4) {
    const alpha = sums[at + 3]!
    for (let c = 0; c < 3; c++) small[i + c] = sums[at + c]! / (alpha || 1)
    small[i + 3] = alpha / sums[at + 4]!
  }
  return { data: small, width: w, height: h } as ImageData
}

interface Encoder {
  encode(pixels: Uint8Array, width: number, height: number, options: object): Uint8Array | null
}
interface Decoder {
  decode(data: Uint8Array, turn?: boolean): ImageData | null
}

type Start = (options: object) => Promise<unknown>

/** What `Job` is about, by the wasm of each codec and that of the compiler. AVIF is only for builds, as it is ten times the size of the others together. */
export function codecs(wasm: Record<string, WebAssembly.Module>, avif?: Start) {
  /** Starts the codec at the first call, and keeps it for the next image. */
  function codec<T>(name: string, start: Start) {
    let it: Promise<T> | undefined
    return () => (it ??= (start as (options: object) => Promise<T>)({ instantiateWasm: (imports: WebAssembly.Imports, done: (it: WebAssembly.Instance) => void) => {
      const instance = new WebAssembly.Instance(wasm[name]!, imports)
      done(instance)
      return instance.exports
    } }))
  }
  const all = { avif: codec<Encoder>('avif', avif!), webp: codec<Encoder>('webp', webp), jpeg: codec<Decoder>('jpeg', jpeg), unwebp: codec<Decoder>('unwebp', unwebp) }
  let ready = false

  async function decode(data: Uint8Array) {
    if (data[0] === 0x52) return (await all.unwebp()).decode(data)
    if (data[0] !== 0x89) return (await all.jpeg()).decode(data, false)
    if (!ready) initSync(wasm.png!)
    ready = true
    return png(data)
  }

  /** The compiler has the effects, as those of the engine. */
  function paint(pixels: Uint8Array, steps: Step[]) {
    const { x, put } = compiler(wasm.precompile!)
    const [at] = put(pixels)
    for (const [kind, ...numbers] of steps) {
      const place = x.blood_alloc(numbers.length * 4, 16) >>> 0
      new Float32Array(x.memory.buffer, place, numbers.length).set(numbers)
      if (x.bc_paint(at, pixels.length, kind, place, numbers.length)) throw new Error('not a step')
    }
    return new Uint8Array(x.memory.buffer, at, pixels.length).slice()
  }

  return async ({ data, to, quality, half, steps, width }: Job): Promise<Uint8Array> => {
    const whole = await decode(data)
    if (!whole) throw new Error('not an image')
    const image = width ? scaled(whole, width) : whole
    const own = new Uint8Array(image.data.buffer)
    const pixels = steps ? paint(own, steps) : own
    const write = async (name: 'webp' | 'avif', options: object) => {
      const made = (await all[name]()).encode(pixels, image.width, image.height, options)
      if (!made) throw new Error('not encoded')
      return made
    }
    if (width) {
      const [exact, rough] = [await write('webp', LOSSLESS), await write('avif', ROUGH)]
      return exact.length <= rough.length ? exact : rough
    }
    if (to === 'avif') return write('avif', { ...LOSSY, quality, qualityAlpha: Math.max(quality, LOSSY.qualityAlpha), subsample: half ? 1 : 3 })
    return write('webp', to === 'webp' ? LOSSLESS : { ...LOSSY_WEBP, quality })
  }
}
