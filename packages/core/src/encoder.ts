/** A thread that writes images, one after the other, with the codecs of jSquash. Core's build bundles it into dist/encode/, next to their wasm. */
import { readFileSync } from 'node:fs'
import { parentPort } from 'node:worker_threads'
import type { Exports, Step } from './convert.ts'
import avif from '@jsquash/avif/codec/enc/avif_enc.js'
import jpeg from '@jsquash/jpeg/codec/dec/mozjpeg_dec.js'
import { decode as png, initSync } from '@jsquash/png/codec/pkg/squoosh_png.js'
import webp from '@jsquash/webp/codec/enc/webp_enc_simd.js'

/** `quality` is for AVIF, and WebP has none: it loses nothing. `half`: colors at half the size, which takes half the memory. */
export interface Job {
  data: Uint8Array
  to: 'webp' | 'avif'
  quality: number
  half: boolean
  /** Effects that the colors go through first. */
  steps?: Step[]
}

// What the decoders give back. Node has none.
globalThis.ImageData ??= class {
  constructor(readonly data: Uint8ClampedArray, readonly width: number, readonly height: number) {}
} as unknown as typeof ImageData

const wasm = (name: string) => new WebAssembly.Module(readFileSync(new URL(`${name}.wasm`, import.meta.url)))

interface Encoder {
  encode(pixels: Uint8Array, width: number, height: number, options: object): Uint8Array | null
}
interface Decoder {
  decode(data: Uint8Array, turn: boolean): ImageData | null
}

/** Starts the codec at the first call, and keeps it for the next image. */
function codec<T>(name: string, start: (options: object) => Promise<unknown>) {
  let it: Promise<T> | undefined
  return () => (it ??= (start as (options: object) => Promise<T>)({ instantiateWasm: (imports: WebAssembly.Imports, done: (it: WebAssembly.Instance) => void) => {
    const instance = new WebAssembly.Instance(wasm(name), imports)
    done(instance)
    return instance.exports
  } }))
}
const codecs = { avif: codec<Encoder>('avif', avif), webp: codec<Encoder>('webp', webp), jpeg: codec<Decoder>('jpeg', jpeg) }
let ready = false

async function decode(data: Uint8Array) {
  if (data[0] !== 0x89) return (await codecs.jpeg()).decode(data, false)
  if (!ready) initSync(wasm('png'))
  ready = true
  return png(data)
}

/** The compiler has the effects, as those of the engine. */
function paint(pixels: Uint8Array, steps: Step[]) {
  const x = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(new URL('../precompile.wasm', import.meta.url)))).exports as unknown as Exports
  const at = x.blood_alloc(pixels.length, 16) >>> 0
  if (!at) throw new Error('out of memory')
  new Uint8Array(x.memory.buffer).set(pixels, at)
  for (const [kind, ...numbers] of steps) {
    const place = x.blood_alloc(numbers.length * 4, 16) >>> 0
    new Float32Array(x.memory.buffer, place, numbers.length).set(numbers)
    if (x.bc_paint(at, pixels.length, kind, place, numbers.length)) throw new Error('not a step')
  }
  return new Uint8Array(x.memory.buffer, at, pixels.length).slice()
}

const LOSSLESS = {
  quality: 75, method: 4, lossless: 1, alpha_quality: 100, near_lossless: 100, exact: 0,
  // What libwebp has by itself, but the binding wants to hear.
  target_size: 0, target_PSNR: 0, sns_strength: 50, filter_strength: 60, filter_sharpness: 0, filter_type: 1, partitions: 0, segments: 4, pass: 1, show_compressed: 0,
  preprocessing: 0, autofilter: 0, partition_limit: 0, alpha_compression: 1, alpha_filtering: 1, image_hint: 0, emulate_jpeg_size: 0, thread_level: 0, low_memory: 0,
  use_delta_palette: 0, use_sharp_yuv: 0,
}
/** Speed 8 takes a quarter of the time of 6, for 6% more bytes. Transparency hardly loses anything at 90, and nothing at 100 for a tenth more. */
const LOSSY = { speed: 8, qualityAlpha: 90, denoiseLevel: 0, tileColsLog2: 0, tileRowsLog2: 0, chromaDeltaQ: false, sharpness: 0, tune: 0, enableSharpYUV: false, bitDepth: 8 }

// What fails ends the thread, as a codec may be in any state after that.
parentPort!.on('message', async ({ data, to, quality, half, steps }: Job) => {
  const image = await decode(data)
  if (!image) throw new Error('not an image')
  const own = new Uint8Array(image.data.buffer)
  const pixels = steps ? paint(own, steps) : own
  const made = to === 'webp'
    ? (await codecs.webp()).encode(pixels, image.width, image.height, LOSSLESS)
    : (await codecs.avif()).encode(pixels, image.width, image.height, { ...LOSSY, quality, qualityAlpha: Math.max(quality, LOSSY.qualityAlpha), subsample: half ? 1 : 3 })
  if (!made) throw new Error('not encoded')
  parentPort!.postMessage(made)
})
