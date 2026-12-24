import type { Size } from "./corpus.ts"

const SEEK = 3
const ERRORS: Record<number, string> = {
  [-1]: "bad handle, or an earlier call trapped", [-2]: "not a Lottie file", [-3]: "unsupported",
  [-4]: "limits exceeded", [-5]: "bad argument",
}

type Exports = Record<string, (...args: any[]) => any> & { memory: WebAssembly.Memory }
interface Buffer_ {
  ptr: number
  len: number
}

/** A piece of text the engine cannot draw by itself, and how it wants it: `size` is pixels per em. */
export interface GlyphWant {
  slot: number
  font: number
  size: number
  stroke: number
  text: string
}

/** 8-bit coverage. `left` and `top` go from the origin on the baseline to the corner of the picture. */
export interface GlyphPicture {
  w: number
  h: number
  coverage: Uint8Array
  advance: number
  left: number
  top: number
}

export interface EngineImage {
  w: number
  h: number
  rgba: Uint8Array
}

/** Drives engine.whole.wasm through docs/abi.md, as the player's worker does, but frame by frame. Runs in Node and in pages. */
export class Engine {
  #x: Exports
  #handle: bigint

  constructor(module: WebAssembly.Module) {
    this.#x = new WebAssembly.Instance(module, {}).exports as unknown as Exports
    this.#handle = this.#x.bl_engine_new()
    // Every module there is or will be: they are all in the file, so nothing has to be fetched.
    this.#x.bl_have(this.#handle, -1)
  }

  load(json: Uint8Array): Animation {
    const data = this.alloc(json.length)
    this.bytes(data).set(json)
    const id = this.call("bl_load", data.ptr, data.len)
    this.#x.blood_free(data.ptr, data.len)
    return new Animation(this, id)
  }

  /** Calls an export with the engine handle in front, and throws its error code as words. */
  call(name: string, ...args: number[]): number {
    const answer: number = this.#x[name](this.#handle, ...args)
    if (answer < 0) throw new Error(`${name}: ${ERRORS[answer] ?? answer}`)
    return answer
  }

  /** `call` for exports whose errors are answers. */
  ask(name: string, ...args: number[]): number {
    return this.#x[name](this.#handle, ...args)
  }

  has(name: string): boolean {
    return name in this.#x
  }

  alloc(len: number): Buffer_ {
    const ptr = this.#x.blood_alloc(Math.max(len, 1), 16) >>> 0
    if (!ptr) throw new Error("out of memory")
    return { ptr, len }
  }

  free({ ptr, len }: Buffer_): void {
    this.#x.blood_free(ptr, Math.max(len, 1))
  }

  /** Valid until the next call that can allocate. */
  bytes({ ptr, len }: Buffer_): Uint8Array {
    return new Uint8Array(this.#x.memory.buffer, ptr, len)
  }

  floats({ ptr, len }: Buffer_): Float32Array {
    return new Float32Array(this.#x.memory.buffer, ptr, len / 4)
  }
}

export class Animation {
  #engine: Engine
  #id: number
  #pixels?: Buffer_
  #rect: Buffer_
  #changed = false

  constructor(engine: Engine, id: number) {
    this.#engine = engine
    this.#id = id
    this.#rect = engine.alloc(16)
  }

  /** `width, height, fps, in, out, images, markers, fonts, warnings` */
  info(): number[] {
    const out = this.#engine.alloc(9 * 4)
    this.#engine.call("bl_info", this.#id, out.ptr, 9)
    const info = [...this.#engine.floats(out)]
    this.#engine.free(out)
    return info
  }

  /** Paths of the images the file wants, in the order `supply` numbers them. */
  imageSources(): string[] {
    const e = this.#engine
    const count = this.info()[5]
    if (!count || !e.has("bl_string")) return []
    let text = e.alloc(1 << 20)
    const nums = e.alloc(8)
    const read = (i: number) => e.call("bl_string", this.#id, 0, i, text.ptr, text.len, nums.ptr, 2)
    const sources = Array.from({ length: count }, (_, i) => {
      const length = read(i)
      if (length > text.len) {
        e.free(text)
        text = e.alloc(length)
        read(i)
      }
      return new TextDecoder().decode(e.bytes(text).slice(0, length))
    })
    e.free(text)
    e.free(nums)
    return sources
  }

  /** The size of an image in the file, and the largest it is on the canvas in `frames`: 0 if it is not to be seen. */
  imageSize(index: number, frames: number[]): { declared: Size; shown: Size } {
    const e = this.#engine
    const out = e.alloc(this.info()[5]! * 8)
    const shown = { w: 0, h: 0 }
    for (const frame of frames) {
      e.call("bl_images", this.#id, frame, out.ptr, out.len / 4)
      const [w, h] = e.floats(out).subarray(index * 2).map((size) => (size < 0 ? Infinity : Math.ceil(size - 0.01)))
      shown.w = Math.max(shown.w, w!)
      shown.h = Math.max(shown.h, h!)
    }
    e.call("bl_string", this.#id, 0, index, out.ptr, 0, out.ptr, 2)
    const [w, h] = e.floats(out)
    e.free(out)
    return { declared: { w: w!, h: h! }, shown }
  }

  supply(index: number, image: EngineImage): void {
    const data = this.#engine.alloc(image.rgba.length)
    this.#engine.bytes(data).set(image.rgba)
    this.#engine.call("bl_image", this.#id, index, image.w, image.h, data.ptr, data.len)
    this.#engine.free(data)
  }

  /** What the last `draw` had to leave out. Supply it all and draw again. */
  glyphWants(): GlyphWant[] {
    const e = this.#engine
    const wants: GlyphWant[] = []
    if (!e.has("bl_glyph_want")) return wants
    const text = e.alloc(1024)
    const nums = e.alloc(16)
    for (;;) {
      const length = e.ask("bl_glyph_want", this.#id, wants.length, text.ptr, text.len, nums.ptr, 4)
      if (length < 0) break
      const [slot, font, size, stroke] = e.floats(nums)
      wants.push({ slot, font, size, stroke, text: new TextDecoder().decode(e.bytes(text).slice(0, length)) })
    }
    e.free(text)
    e.free(nums)
    return wants
  }

  supplyGlyph(slot: number, { w, h, coverage, advance, left, top }: GlyphPicture): void {
    const e = this.#engine
    const data = e.alloc(coverage.length)
    const nums = e.alloc(12)
    e.bytes(data).set(coverage)
    e.floats(nums).set([advance, left, top])
    e.call("bl_glyph", this.#id, slot, w, h, data.ptr, coverage.length, nums.ptr, 3)
    e.free(data)
    e.free(nums)
  }

  resize(size: Size): void {
    if (this.#pixels) this.#engine.free(this.#pixels)
    this.#pixels = this.#engine.alloc(size.w * size.h * 4)
    this.#engine.call("bl_view", this.#id, size.w, size.h, 0, 0.5, 0.5)
  }

  /** What the last `draw` changed: `x, y, w, h`. Empty if it changed nothing. */
  damage(): number[] {
    return this.#changed ? [...new Int32Array(this.#engine.bytes(this.#rect).slice().buffer)] : [0, 0, 0, 0]
  }

  /** Straight RGBA8, valid until the next call. `fresh` starts from an empty canvas. */
  draw(frame: number, fresh: boolean): Uint8Array {
    const e = this.#engine
    const px = this.#pixels!
    e.call("bl_command", this.#id, SEEK, frame, 0)
    this.#changed = 1 === e.call("bl_render", this.#id, fresh ? 1 : 0, px.ptr, px.len, this.#rect.ptr, 4)
    return e.bytes(px)
  }

  unload(): void {
    if (this.#pixels) this.#engine.free(this.#pixels)
    this.#engine.free(this.#rect)
    this.#engine.call("bl_unload", this.#id)
  }
}
