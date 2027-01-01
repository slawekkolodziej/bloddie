/** A typed face for the WebAssembly ABI (docs/abi.md). Nothing here knows about canvases or the page. */
import { Cmd, filmMask, rivMask } from '../protocol.ts'
import type { AnimationInfo } from '../types.ts'
import { bit, compileWasm, expand, FILM_PARTS, loadActs, loadFilm, loadMachine, loadReel, loadTranslate, once, parts, RICH_FILM, rivUrls, type Part } from './load.ts'
import { ZIP } from './modules.ts'

export interface Heap {
  memory: WebAssembly.Memory
  blood_alloc(len: number, align: number): number
  blood_free(ptr: number, len: number): void
}

export interface Exports extends Heap {
  bl_engine_new(): bigint
  bl_have(h: bigint, modules: number): number
  bl_needs(h: bigint, id: number): number
  bl_load(h: bigint, ptr: number, len: number): number
  bl_unload(h: bigint, id: number): number
  bl_info(h: bigint, id: number, out: number, n: number): number
  bl_string(h: bigint, id: number, kind: number, index: number, out: number, n: number, nums: number, m: number): number
  bl_image(h: bigint, id: number, index: number, w: number, height: number, rgba: number, len: number): number
  bl_image_want(h: bigint, now: number, out: number, n: number): number
  bl_view(h: bigint, id: number, w: number, height: number, fit: number, ax: number, ay: number, unit: number): number
  bl_command(h: bigint, id: number, cmd: number, a: number, b: number): number
  bl_tick(h: bigint, id: number, now: number, out: number, n: number): number
  bl_render(h: bigint, id: number, fresh: number, px: number, len: number, rect: number, n: number): number
  bl_glyph_want(h: bigint, id: number, index: number, out: number, n: number, nums: number, m: number): number
  bl_glyph(h: bigint, id: number, slot: number, w: number, height: number, ptr: number, len: number, nums: number, m: number): number
  bl_machine(h: bigint, id: number, machine: bigint, op: number, a: number, b: number, name: number, len: number, value: number, valueLen: number, out: number, n: number): number
  bl_sound(h: bigint, data: number, len: number, name: number, nameLen: number, out: number, n: number): number
  bl_theme(h: bigint, id: number, name: number, len: number): number
  bl_slot(h: bigint, id: number, name: number, nameLen: number, json: number, jsonLen: number): number
  tn_shared(): bigint
  tn_load(ptr: number, len: number, mask: number, shared: bigint): bigint
  tn_unload(h: bigint): void
  tn_view(h: bigint, w: number, height: number, fit: number, ax: number, ay: number, unit: number, mat: number, n: number): number
  tn_command(h: bigint, cmd: number, a: number, b: number): number
  tn_tick(h: bigint, now: number, out: number, n: number): number
  tn_render(h: bigint, fresh: number, px: number, len: number, rect: number, n: number): number
}

const NEEDS_ZIP = -6

/** An instance of the core, and the way to add a module to it. */
export interface Core {
  exports: Exports
  wasmUrl?: string
  extend(part: Part): Promise<unknown>
}

export const enum Text {
  Image,
  Marker,
  Font,
  Warning,
  FontStyle,
  FontSource,
  Theme,
}

export const enum Tick {
  Draw = 1,
  Looped = 2,
  Completed = 4,
  Playing = 8,
  /** Its images are not there yet. Time stands still until they are. */
  Waits = 16,
}

/** An answer of the engine, as opposed to a trap: the engine is fine, the input is not. */
export class EngineError extends Error {
  override name = 'EngineError'
}

/** The engine no longer knows an animation it should know, which happens when it trapped before. */
export class LostError extends Error {}

/** For when there is no memory left. */
export const FULL = 'The animation needs too much memory'

/** From -2 down to -5, without -3, which is no longer used; `load` deals with -6 itself. */
const reasons = ['This is not a Lottie file', , 'This file is too large or too deeply nested', 'Bad argument']

export const check = (code: number) => {
  if (code === -1) throw new LostError('The engine lost this animation')
  if (code < 0) throw new EngineError(reasons[-code - 2])
  return code
}

/** Bytes for the numbers of an answer. */
const SCRATCH = 64

const utf8 = new TextDecoder()

/** The two readers use the same allocator and pass answers through a scratch buffer. */
export class Memory<T extends Heap> {
  /** Results of the last `tick`, `image` and `render`, valid until the next call. */
  readonly rect = new Int32Array(4)
  frame = 0
  loops = 0
  protected x: T
  protected scratch: number
  #v: [ArrayBufferLike, Uint8Array, Float32Array, Int32Array] | undefined

  constructor(exports: T) {
    this.x = exports
    this.scratch = this.alloc(SCRATCH)
  }

  #sync() {
    const { buffer } = this.x.memory
    return this.#v?.[0] === buffer
      ? this.#v
      : (this.#v = [buffer, new Uint8Array(buffer), new Float32Array(buffer, this.scratch, SCRATCH >> 2), new Int32Array(buffer, this.scratch, 4)])
  }

  /** The current memory. Growing it detaches older views, so never keep the result across calls. */
  get bytes() {
    return this.#sync()[1]
  }

  alloc(size: number): number {
    const ptr = this.x.blood_alloc(size, 16) >>> 0
    if (!ptr) throw new WebAssembly.RuntimeError(FULL)
    return ptr
  }

  free(ptr: number, size: number) {
    this.x.blood_free(ptr, size)
  }

  /** Live scratch floats; copy with `numbers()` if held across calls that may grow memory. */
  protected floats() {
    return this.#sync()[2]
  }

  /** Copies the four damage-rect ints from scratch into `this.rect`. */
  protected readRect() {
    this.rect.set(this.#sync()[3])
  }

  /** The first numbers of the last answer. */
  numbers(count: number) {
    return this.floats().slice(0, count)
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

/** Minimal compiled-Lottie reader inlined in worker.js so plain films avoid an extra film.js round trip. */
class BasicFilm extends Memory<Exports> {
  waits = 0
  modules = 0
  mask: number
  shared: bigint

  constructor(exports: Exports, mask: number, shared: bigint) {
    super(exports)
    this.mask = mask
    this.shared = shared
  }

  needs() { return 0 }
  async extend() { return [] as string[] }
  lacks() { return false }

  async load(packed: Uint8Array) {
    const data = new Uint8Array(await new Response(new Response(packed as BlobPart as BodyInit).body!.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer())
    const w = new Uint32Array(data.buffer, 0, 5)
    const f = new Float32Array(data.buffer, 20, 5)
    const more = JSON.parse(utf8.decode(data.subarray(40 + w[0]! * 4 + w[1]! + w[2]! + w[3]! + w[4]!)) || '{}')
    const info: AnimationInfo = {
      width: f[0]!, height: f[1]!, frameRate: f[2]!, firstFrame: f[3]!, lastFrame: f[4]!,
      duration: (f[4]! - f[3]!) / f[2]!, markers: [], themes: [], warnings: [], ...more,
      settings: { autoplay: false, loop: false, speed: 1, direction: 1, bounce: false, stateMachine: false, ...more.settings },
    }
    const h = this.lend(data, (ptr) => this.x.tn_load(ptr, data.length, this.mask, this.shared))
    if (!h) throw new WebAssembly.RuntimeError(FULL)
    return { h, info, said: new Set<string>() }
  }

  unload({ h }: { h: bigint }) { this.x.tn_unload(h) }
  info({ h, info }: { h: bigint; info: AnimationInfo }) {
    if (this.x.tn_command(h, 99, 0, 0) === -1) throw new LostError()
    return info
  }
  view({ h }: { h: bigint }, w: number, height: number, fit: number, ax: number, ay: number, unit: number) {
    check(this.x.tn_view(h, w, height, fit, ax, ay, unit, this.scratch, 6))
  }
  command({ h }: { h: bigint }, cmd: number, a = 0, b = 0) { check(this.x.tn_command(h, cmd, a, b)) }
  slot(f: { said: Set<string> }, _: string, v: string) { if (v) this.no(f, 'setSlot()') }
  theme(f: { said: Set<string> }, v: string) { if (v) this.no(f, 'themes') }
  no({ said }: { said: Set<string> }, what: string) {
    if (said.has(what)) return
    said.add(what)
    throw new EngineError(`A compiled animation has no ${what}. Use the engine: add render="engine" to the tag, or import the file with "?bloddie&render=engine"`)
  }
  tick({ h }: { h: bigint }, now: number): number {
    const bits = check(this.x.tn_tick(h, now, this.scratch, 2))
    const f = this.floats()
    this.frame = f[0]!
    this.loops = f[1]!
    return bits
  }
  render({ h }: { h: bigint }, fresh: boolean, px: number, size: number): boolean {
    const changed = check(this.x.tn_render(h, +fresh, px, size, this.scratch, 4))
    this.readRect()
    return !!changed
  }
}

export class Engine extends Memory<Exports> {
  /** The last frame was not drawn because an image is not there yet. */
  waits = 0
  /** Some of what the last render drew had to be left out, now or before: it would have taken too long. */
  over = 0
  /** Has the images decoded that `render` finds it should have. */
  pump: (() => void) | undefined
  /** Bits of the modules that are there. */
  modules = 0
  #extend: Core['extend']
  #wasmUrl: string | undefined
  #coming = new Map<Part, Promise<void>>()
  #h = 0n
  #shared = 0n
  #films = new Map<number, Promise<Engine>>()
  #reels = new Map<number, Promise<Engine>>()
  acts = () => Promise.all([loadActs(), loadMachine()])

  constructor({ exports, extend, wasmUrl }: Core) {
    super(exports)
    this.#extend = extend
    this.#wasmUrl = wasmUrl
  }

  /** One shared raster.Renderer + dlist.List handle per worker instance across all compiled Lottie and Rive animations. */
  #pool() {
    return (this.#shared ||= this.x.tn_shared?.() ?? 0n)
  }

  /** Translates an uncompiled `.riv` file on demand and opens it in the unified reel reader. */
  async riv(data: Uint8Array, machine?: boolean | string | null, sound?: boolean): Promise<Engine> {
    const mod = await loadTranslate()
    return mod.open(this, this.x, this.#pool(), rivUrls, this.#wasmUrl, data, machine, sound, loadReel, compileWasm)
  }

  /** Each reader owns its handles. All borrow this unified wasm instance and its installed modules. */
  async reader(url: string | undefined): Promise<Engine> {
    if (!url) return this
    const riv = rivMask(url)
    if (riv !== undefined) {
      const need = riv | bit('reel')
      return once(this.#reels, need, async () => {
        const [reel, missing] = await Promise.all([loadReel(), this.extend(need)])
        if (missing.length) throw new Error(missing.join(', '))
        return reel.reader(this.x, need, this.#pool())
      })
    }
    const film = filmMask(url)
    if (film === undefined) return this
    const need = film & FILM_PARTS
    const rich = !!(film & RICH_FILM)
    return once(this.#films, rich ? need | 1 : need, async () => {
      if (!rich) {
        const missing = need ? await this.extend(need) : []
        if (missing.length) throw new Error(missing.join(', '))
        return new BasicFilm(this.x, need, this.#pool()) as unknown as Engine
      }
      const [mod, missing] = await Promise.all([loadFilm(), need ? this.extend(need) : Promise.resolve([])])
      if (missing.length) throw new Error(missing.join(', '))
      return mod.reader(this, this.x, need, this.#pool())
    })
  }

  async load(data: Uint8Array, pre?: [string[], number]): Promise<number> {
    if (!this.#h) {
      if ('tn_load' in this.x) await this.#add('original')
      if (!this.#h) {
        this.#h = this.x.bl_engine_new()
        check(this.x.bl_have(this.#h, this.modules))
      }
    }
    const load = () => this.lend(data, (ptr) => this.x.bl_load(this.#h, ptr, data.length))
    let id = load()
    if (id === NEEDS_ZIP) {
      const [missing] = await this.extend(ZIP)
      if (missing) throw new Error(missing)
      id = load()
    }
    if (id <= -64) {
      const need = expand(-id & ~64)
      const failed = await this.extend(need)
      if (pre) {
        pre[0].push(...failed)
        pre[1] = need
      }
      const missing = need & ~this.modules
      if (missing) check(this.x.bl_have(this.#h, (missing | 0x8000_0000) >>> 0))
      id = load()
    }
    return check(id)
  }

  /** The modules it takes to draw an animation in full. Only a slot can change the answer. */
  needs(id: number): number {
    return check(this.x.bl_needs(this.#h, id))
  }

  /** Adds modules, all at once. Answers what is wrong with those that could not be had; features in them stay out. */
  async extend(modules: number): Promise<string[]> {
    modules = expand(modules)
    const missing = parts.filter((part) => modules & ~this.modules & bit(part))
    const failed: string[] = []
    await Promise.all(missing.map((part) => this.#add(part).catch((error: Error) => failed.push(error.message))))
    let usable = this.modules
    for (const part of parts) {
      const b = bit(part)
      if ((usable & b) === b && (expand(b) & this.modules) !== expand(b)) usable &= ~b
    }
    if (this.#h && usable) check(this.x.bl_have(this.#h, usable))
    return failed
  }

  #add(part: Part): Promise<void> {
    return once(this.#coming, part, async () => {
      try {
        await this.#extend(part)
        this.modules |= bit(part)
      } catch (error) {
        const message = `${part}.wasm could not be loaded: ${(error as Error).message}`
        console.warn(`bloddie: ${message}`)
        throw new Error(message)
      }
    })
  }

  /** Calls exports that only code loaded on demand uses. The last argument is room for a few numbers. */
  ask(run: (x: Exports, h: bigint, nums: number) => number): number {
    return run(this.x, this.#h, this.scratch)
  }

  unload(id: number) {
    this.x.bl_unload(this.#h, id)
  }

  info(id: number): AnimationInfo & { images: number } {
    check(this.x.bl_info(this.#h, id, this.scratch, 15))
    const numbers = this.numbers(15)
    const [width, height, frameRate, firstFrame, lastFrame, images, markers, , warnings, themes, autoplay, loops, speed, bounce] = numbers
    const background = new Uint32Array(numbers.buffer)[14]
    const texts = (kind: Text, length: number) => Array.from({ length }, (_, i) => this.text(id, kind, i))
    return {
      width: width!,
      height: height!,
      frameRate: frameRate!,
      firstFrame: firstFrame!,
      lastFrame: lastFrame!,
      duration: (lastFrame! - firstFrame!) / frameRate!,
      markers: texts(Text.Marker, markers!).map(({ text, a, b }) => ({ name: text, start: a, duration: b })),
      themes: texts(Text.Theme, themes!).map(({ text }) => text),
      settings: {
        autoplay: !!autoplay,
        loop: loops! > 1 ? loops! : !loops,
        speed: Math.abs(speed!),
        direction: speed! < 0 ? -1 : 1,
        bounce: !!(bounce! & 1),
        stateMachine: bounce! > 1,
      },
      background: background ? `#${background.toString(16).padStart(8, '0')}` : undefined,
      warnings: texts(Text.Warning, warnings!).map(({ text }) => text),
      images: images!,
    }
  }

  /** A string of the file with the two numbers that belong to it. */
  text(id: number, kind: Text, index: number): { text: string; a: number; b: number } {
    const read = (ptr: number, room: number) => check(this.x.bl_string(this.#h, id, kind, index, ptr, room, this.scratch, 4))
    const length = read(0, 0)
    const text = this.lend(new Uint8Array(length), (ptr) => {
      read(ptr, length)
      return utf8.decode(this.bytes.subarray(ptr, ptr + length))
    })
    const [a, b] = this.numbers(2)
    return { text, a: a!, b: b! }
  }

  /** Whether the last render had to leave text out because nobody has drawn its glyphs yet. */
  lacks(id: number): boolean {
    return this.x.bl_glyph_want(this.#h, id, 0, 0, 0, 0, 0) >= 0
  }

  /** `unit`: how many of these pixels a CSS pixel has. `part`: how much smaller it is than it should be, and `same` if only that is new. */
  view(id: number, width: number, height: number, fit: number, x: number, y: number, unit = 1, part = 1, same = false) {
    this.command(id, Cmd.Rescale, part, +same)
    check(this.x.bl_view(this.#h, id, width, height, fit, x, y, unit))
  }

  command(id: number, cmd: number, a = 0, b = 0) {
    check(this.x.bl_command(this.#h, id, cmd, a, b))
  }

  slot(id: number, name: string, json: string) {
    const code = this.#say(name, (n, nl) => this.#say(json, (j, jl) => this.x.bl_slot(this.#h, id, n, nl, j, jl)))
    if (code === -5) throw new EngineError(`Unknown or unused slot "${name}"`)
    check(code)
  }

  theme(id: number, name: string) {
    check(this.#say(name, (n, nl) => this.x.bl_theme(this.#h, id, n, nl)))
  }

  /** Runs `use` with the address and length of a text. */
  #say(text: string, use: (ptr: number, length: number) => number): number {
    const data = new TextEncoder().encode(text)
    return this.lend(data, (ptr) => use(ptr, data.length))
  }

  /** Answers `Tick` bits and sets `frame` and `loops`. */
  tick(id: number, now: number): number {
    const bits = check(this.x.bl_tick(this.#h, id, now, this.scratch, 2))
    const f = this.floats()
    this.frame = f[0]!
    this.loops = f[1]!
    return bits
  }

  /** Draws into `size` bytes at `px`. Answers whether anything changed and sets `rect`. */
  render(id: number, fresh: boolean, px: number, size: number): boolean {
    const bits = check(this.x.bl_render(this.#h, id, +fresh, px, size, this.scratch, 4))
    this.readRect()
    this.waits = bits & 2
    this.over = bits & 8
    if (bits & 4) this.pump?.()
    return !!(bits & 1)
  }
}
