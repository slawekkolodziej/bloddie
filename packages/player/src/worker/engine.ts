/** A typed face for the WebAssembly ABI (docs/abi.md). Nothing here knows about canvases or the page. */
import type { AnimationInfo } from '../types.ts'
import { once, parts, type Part } from './load.ts'

export interface Exports {
  memory: WebAssembly.Memory
  blood_alloc(len: number, align: number): number
  blood_free(ptr: number, len: number): void
  bl_engine_new(): bigint
  bl_have(h: bigint, modules: number): number
  bl_needs(h: bigint, id: number): number
  bl_load(h: bigint, ptr: number, len: number): number
  bl_unload(h: bigint, id: number): number
  bl_info(h: bigint, id: number, out: number, n: number): number
  bl_string(h: bigint, id: number, kind: number, index: number, out: number, n: number, nums: number, m: number): number
  bl_image(h: bigint, id: number, index: number, w: number, height: number, rgba: number, len: number): number
  bl_image_share(h: bigint, id: number, index: number, other: number, otherIndex: number): number
  bl_images(h: bigint, id: number, frame: number, out: number, n: number): number
  bl_view(h: bigint, id: number, w: number, height: number, fit: number, ax: number, ay: number): number
  bl_command(h: bigint, id: number, cmd: number, a: number, b: number): number
  bl_tick(h: bigint, id: number, now: number, out: number, n: number): number
  bl_render(h: bigint, id: number, fresh: number, px: number, len: number, rect: number, n: number): number
  bl_glyph_want(h: bigint, id: number, index: number, out: number, n: number, nums: number, m: number): number
  bl_glyph(h: bigint, id: number, slot: number, w: number, height: number, ptr: number, len: number, nums: number, m: number): number
  bl_slot(h: bigint, id: number, name: number, nameLen: number, json: number, jsonLen: number): number
}

export const TEXT = 4
export const ZIP = 8
const NEEDS_ZIP = -6

/** An instance of the core, and the way to add a module to it. */
export interface Core {
  exports: Exports
  extend(part: Part): Promise<void>
}

export const enum Text {
  Image,
  Marker,
  Font,
  Warning,
  FontStyle,
  FontSource,
}

export const enum Tick {
  Draw = 1,
  Looped = 2,
  Completed = 4,
  Playing = 8,
}

/** An answer of the engine, as opposed to a trap: the engine is fine, the input is not. */
export class EngineError extends Error {}

/** The engine no longer knows an animation it should know, which happens when it trapped before. */
export class LostError extends Error {}

const reasons: Record<number, string> = {
  [-2]: 'This is not a Lottie file',
  [-4]: 'This file is too large or too deeply nested',
  [-5]: 'Bad argument',
}

const check = (code: number) => {
  if (code === -1) throw new LostError('The engine lost this animation')
  if (code < 0) throw new EngineError(reasons[code] ?? `Engine error ${code}`)
  return code
}

/** Bytes at the start of the scratch block used for numbers; the rest is for text. */
const NUMBERS = 64
const SCRATCH = 1024

export class Engine {
  /** Results of the last `tick`, `image` and `render`, valid until the next call. */
  readonly rect = new Int32Array(4)
  frame = 0
  loops = 0
  /** Bits of the modules that are there. */
  modules = 0
  #x: Exports
  #extend: Core['extend']
  #coming = new Map<Part, Promise<void>>()
  #h: bigint
  #scratch: number
  #bytes = new Uint8Array()
  #floats = new Float32Array()
  #ints = new Int32Array()

  constructor({ exports, extend }: Core) {
    this.#x = exports
    this.#extend = extend
    this.#h = exports.bl_engine_new()
    this.#scratch = this.alloc(SCRATCH)
  }

  get memory() {
    return this.#x.memory.buffer.byteLength
  }

  /** The current memory. Growing it detaches older views, so never keep the result across calls. */
  get bytes() {
    const { buffer } = this.#x.memory
    if (this.#bytes.buffer !== buffer) {
      this.#bytes = new Uint8Array(buffer)
      this.#floats = new Float32Array(buffer)
      this.#ints = new Int32Array(buffer)
    }
    return this.#bytes
  }

  alloc(size: number): number {
    const ptr = this.#x.blood_alloc(size, 16) >>> 0
    if (!ptr) throw new EngineError('Out of memory')
    return ptr
  }

  free(ptr: number, size: number) {
    this.#x.blood_free(ptr, size)
  }

  async load(data: Uint8Array): Promise<number> {
    const load = () => this.lend(data, (ptr) => this.#x.bl_load(this.#h, ptr, data.length))
    let id = load()
    if (id === NEEDS_ZIP) {
      if ((await this.extend(ZIP)).length) throw new Error('zip.wasm could not be loaded')
      id = load()
    }
    return check(id)
  }

  /** The modules it takes to draw an animation in full. Only a slot can change the answer. */
  needs(id: number): number {
    return check(this.#x.bl_needs(this.#h, id))
  }

  /** Adds modules, all at once. Answers the names of those that could not be had; features in them stay out. */
  async extend(modules: number): Promise<Part[]> {
    const missing = parts.filter((_, i) => modules & ~this.modules & (1 << i))
    const failed = await Promise.all(missing.map((part) => this.#add(part).then(() => [], () => [part])))
    return failed.flat()
  }

  #add(part: Part): Promise<void> {
    return once(this.#coming, part, async () => {
      try {
        await this.#extend(part)
        const bit = 1 << parts.indexOf(part)
        check(this.#x.bl_have(this.#h, bit))
        this.modules |= bit
      } catch (error) {
        console.warn(`bloddie: ${part}.wasm could not be loaded: ${(error as Error).message}`)
        throw error
      }
    })
  }

  /** Calls exports that only code loaded on demand uses. The last argument is room for a few numbers. */
  ask(run: (x: Exports, h: bigint, nums: number) => number): number {
    return run(this.#x, this.#h, this.#scratch)
  }

  unload(id: number) {
    this.#x.bl_unload(this.#h, id)
  }

  info(id: number): AnimationInfo & { images: number } {
    check(this.#x.bl_info(this.#h, id, this.#scratch, 9))
    const [width, height, frameRate, firstFrame, lastFrame, images, markers, , warnings] = this.numbers(9)
    return {
      width: width!,
      height: height!,
      frameRate: frameRate!,
      firstFrame: firstFrame!,
      lastFrame: lastFrame!,
      duration: (lastFrame! - firstFrame!) / frameRate!,
      markers: Array.from({ length: markers! }, (_, i) => {
        const { text, a, b } = this.text(id, Text.Marker, i)
        return { name: text, start: a, duration: b }
      }),
      warnings: Array.from({ length: warnings! }, (_, i) => this.text(id, Text.Warning, i).text),
      images: images!,
    }
  }

  /** A string of the file with the two numbers that belong to it. */
  text(id: number, kind: Text, index: number): { text: string; a: number; b: number } {
    let room = SCRATCH - NUMBERS
    let ptr = this.#scratch + NUMBERS
    const read = () => check(this.#x.bl_string(this.#h, id, kind, index, ptr, room, this.#scratch, 2))
    let length = read()
    const large = length > room
    if (large) {
      room = length
      ptr = this.alloc(room)
      length = read()
    }
    const text = new TextDecoder().decode(this.bytes.subarray(ptr, ptr + length))
    if (large) this.free(ptr, room)
    const [a, b] = this.numbers(2)
    return { text, a: a!, b: b! }
  }

  /** Whether the last render had to leave text out because nobody has drawn its glyphs yet. */
  lacks(id: number): boolean {
    return this.#x.bl_glyph_want(this.#h, id, 0, 0, 0, 0, 0) >= 0
  }

  view(id: number, width: number, height: number, fit: number, x: number, y: number) {
    check(this.#x.bl_view(this.#h, id, width, height, fit, x, y))
  }

  command(id: number, cmd: number, a = 0, b = 0) {
    check(this.#x.bl_command(this.#h, id, cmd, a, b))
  }

  slot(id: number, name: string, json: string) {
    const encoder = new TextEncoder()
    const [n, j] = [encoder.encode(name), encoder.encode(json)]
    check(
      this.lend(n, (np) => this.lend(j, (jp) => this.#x.bl_slot(this.#h, id, np, n.length, jp, j.length))),
    )
  }

  /** Answers `Tick` bits and sets `frame` and `loops`. */
  tick(id: number, now: number): number {
    const bits = check(this.#x.bl_tick(this.#h, id, now, this.#scratch, 2))
    void this.bytes
    this.frame = this.#floats[this.#scratch >> 2]!
    this.loops = this.#floats[(this.#scratch >> 2) + 1]!
    return bits
  }

  /** Draws into `size` bytes at `px`. Answers whether anything changed and sets `rect`. */
  render(id: number, fresh: boolean, px: number, size: number): boolean {
    const changed = check(this.#x.bl_render(this.#h, id, +fresh, px, size, this.#scratch, 4))
    void this.bytes
    for (let i = 0; i < 4; i++) this.rect[i] = this.#ints[(this.#scratch >> 2) + i]!
    return changed > 0
  }

  /** The first numbers of the last answer. */
  numbers(count: number) {
    void this.bytes
    return this.#floats.slice(this.#scratch >> 2, (this.#scratch >> 2) + count)
  }

  /** Runs `use` with a copy of `data` in wasm memory. A trap leaks the copy; the engine is replaced then. */
  lend<T>(data: Uint8Array | Uint8ClampedArray, use: (ptr: number) => T): T {
    const size = data.length || 1
    const ptr = this.alloc(size)
    this.bytes.set(data, ptr)
    const result = use(ptr)
    this.free(ptr, size)
    return result
  }
}
