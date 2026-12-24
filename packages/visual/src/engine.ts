import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import type { Size } from "./corpus.ts"
import { ROOT } from "./paths.ts"

export const ENGINE_WASM = join(ROOT, "packages/player/dist/engine.wasm")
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

export interface EngineImage {
  w: number
  h: number
  rgba: Uint8Array
}

/** Drives engine.wasm through docs/abi.md, as the player's worker does, but in Node and frame by frame. */
export class Engine {
  #x: Exports
  #handle: bigint
  #module: WebAssembly.Module

  constructor(wasm = ENGINE_WASM) {
    if (!existsSync(wasm)) throw new Error("engine.wasm is missing; run pnpm build:wasm")
    this.#module = new WebAssembly.Module(readFileSync(wasm))
    this.#x = new WebAssembly.Instance(this.#module, {}).exports as unknown as Exports
    this.#handle = this.#x.bl_engine_new()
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
  #size: Size = { w: 0, h: 0 }

  constructor(engine: Engine, id: number) {
    this.#engine = engine
    this.#id = id
    this.#rect = engine.alloc(16)
  }

  /** Paths of the images the file wants, in the order `supply` numbers them. */
  imageSources(): string[] {
    const e = this.#engine
    const info = e.alloc(9 * 4)
    e.call("bl_info", this.#id, info.ptr, 9)
    const count = e.floats(info)[5]
    e.free(info)
    if (!count || !e.has("bl_string")) return []
    const text = e.alloc(1 << 20)
    const nums = e.alloc(8)
    const sources = Array.from({ length: count }, (_, i) => {
      const length = e.call("bl_string", this.#id, 0, i, text.ptr, text.len, nums.ptr, 2)
      return length > text.len ? "" : new TextDecoder().decode(e.bytes(text).slice(0, length))
    })
    e.free(text)
    e.free(nums)
    return sources
  }

  supply(index: number, image: EngineImage): void {
    const data = this.#engine.alloc(image.rgba.length)
    this.#engine.bytes(data).set(image.rgba)
    this.#engine.call("bl_image", this.#id, index, image.w, image.h, data.ptr, data.len)
    this.#engine.free(data)
  }

  resize(size: Size): void {
    if (this.#pixels) this.#engine.free(this.#pixels)
    this.#size = size
    this.#pixels = this.#engine.alloc(size.w * size.h * 4)
    this.#engine.call("bl_view", this.#id, size.w, size.h, 0, 0.5, 0.5)
  }

  /** Straight RGBA8, valid until the next call. `fresh` starts from an empty canvas. */
  draw(frame: number, fresh: boolean): Uint8Array {
    const e = this.#engine
    const px = this.#pixels!
    e.call("bl_command", this.#id, SEEK, frame, 0)
    e.call("bl_render", this.#id, fresh ? 1 : 0, px.ptr, px.len, this.#rect.ptr, 4)
    return e.bytes(px)
  }

  get size(): Size {
    return this.#size
  }

  unload(): void {
    if (this.#pixels) this.#engine.free(this.#pixels)
    this.#engine.free(this.#rect)
    this.#engine.call("bl_unload", this.#id)
  }
}
