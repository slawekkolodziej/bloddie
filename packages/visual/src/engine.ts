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

/** An image to decode at the size `shown`, from a file that is as large as `declared` for the animation. */
export interface ImageWant {
  index: number
  shown: Size
  declared: Size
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
    return new Animation(this, id, json)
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

  #file: Uint8Array

  constructor(engine: Engine, id: number, file: Uint8Array) {
    this.#file = file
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
    const nums = e.alloc(16)
    const read = (i: number) => e.call("bl_string", this.#id, 0, i, text.ptr, text.len, nums.ptr, 4)
    const sources = Array.from({ length: count }, (_, i) => {
      const length = read(i)
      if (length > text.len) {
        e.free(text)
        text = e.alloc(length)
        read(i)
      }
      // Embedded ones are read from the file.
      const [, , at, size] = new Uint32Array(e.bytes(nums).slice().buffer)
      if (size) return JSON.parse(`"${new TextDecoder().decode(this.#file.subarray(at, at! + size))}"`)
      return new TextDecoder().decode(e.bytes(text).slice(0, length))
    })
    e.free(text)
    e.free(nums)
    return sources
  }

  /** Images that the engine wants for what it drew last and what comes soon. It draws only once it has them. */
  imageWants(): ImageWant[] {
    const e = this.#engine
    const wants: ImageWant[] = []
    if (!e.has("bl_image_want")) return wants
    const out = e.alloc(24)
    // Late enough for any size to be final.
    while (e.call("bl_image_want", performance.now() + 1e6, out.ptr, 6) === 1) {
      const [, index, w, h, dw, dh] = e.floats(out)
      wants.push({ index: index!, shown: { w: w!, h: h! }, declared: { w: dw!, h: dh! } })
    }
    e.free(out)
    return wants
  }

  /** Has it draw without an image. */
  lose(index: number): void {
    this.#engine.call("bl_image", this.#id, index, 0, 0, 0, 0)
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
    this.#changed = (e.call("bl_render", this.#id, fresh ? 1 : 0, px.ptr, px.len, this.#rect.ptr, 4) & 1) > 0
    return e.bytes(px)
  }

  unload(): void {
    if (this.#pixels) this.#engine.free(this.#pixels)
    this.#engine.free(this.#rect)
    this.#engine.call("bl_unload", this.#id)
  }
}
