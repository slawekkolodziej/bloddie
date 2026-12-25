/**
 * Stands in for the player's engine.ts in the workers for compiled animations: the same face over blood/tiny, whose
 * clock is that of the engine. raster.ts and canvas.ts add what draws.
 */
import type { AnimationInfo } from '../../player/src/types.ts'
import { check, EngineError, LostError } from '../../player/src/worker/engine.ts'
import { type headOf, whole } from './head.ts'

export { EngineError, LostError, Text, Tick } from '../../player/src/worker/engine.ts'

/** Those of blood/tiny/abi.blood. */
export interface Exports {
  memory: WebAssembly.Memory
  blood_alloc(len: number, align: number): number
  blood_free(ptr: number, len: number): void
  tn_load(ptr: number, len: number): bigint
  tn_unload(h: bigint): void
  tn_image(h: bigint, index: number, w: number, height: number, rgba: number, len: number): number
  tn_view(h: bigint, w: number, height: number, fit: number, ax: number, ay: number, unit: number, mat: number, n: number): number
  tn_command(h: bigint, cmd: number, a: number, b: number): number
  tn_tick(h: bigint, now: number, out: number, n: number): number
  tn_render(h: bigint, fresh: number, px: number, len: number, rect: number, n: number): number
}

/** Bytes for the numbers of an answer. */
const SCRATCH = 32
const NO_COMMAND = 99

/** What to write for all that only the engine can do. The worker cannot know whether it is a tag or an import, so this says both. */
export const instead = (what: string) => new EngineError(`${what}. The engine can: write render="engine" on the tag, or import the file with "?bloddie" and without "render"`)

/** An animation, which the player keeps where it has a number of the engine's. */
export interface Film {
  h: bigint
  info: AnimationInfo
  /** What it has complained about: once is enough. */
  said: Set<string>
}

/** A file: its head, what blood/tiny takes, what of `info` is not as usual, and what images.ts adds to the animation. */
interface Opened extends Pick<ReturnType<typeof headOf>, 'width' | 'height' | 'fps' | 'first' | 'last'> {
  data: Uint8Array<ArrayBuffer>
  more: object
  film?: object
}

export class Engine<F extends Film = Film> {
  readonly rect = new Int32Array(4)
  frame = 0
  loops = 0
  // Compiled animations lack nothing, but may wait for images.
  readonly waits: boolean = false
  readonly modules = 0
  readonly needs = () => 0
  readonly extend = async () => []
  readonly lacks = () => false
  protected x: Exports
  protected scratch: number

  constructor(exports: Exports) {
    this.x = exports
    this.scratch = this.alloc(SCRATCH)
  }

  /** The current memory. Growing it detaches older views, so never keep the result across calls. */
  get bytes() {
    return new Uint8Array(this.x.memory.buffer)
  }

  alloc(size: number): number {
    const ptr = this.x.blood_alloc(size, 16) >>> 0
    if (!ptr) throw new EngineError('Out of memory')
    return ptr
  }

  free(ptr: number, size: number) {
    this.x.blood_free(ptr, size)
  }

  async load(source: Response | Uint8Array): Promise<F> {
    // A copy, as others may want it, too.
    const { body } = source instanceof Response ? source.clone() : new Response(source as BodyInit)
    const stream = body!.pipeThrough(new DecompressionStream('deflate-raw'))
    const { width, height, fps: frameRate, first: firstFrame, last: lastFrame, data, more, film } = await this.read(stream).catch(() => Promise.reject(instead('This player only plays files that the build has compiled, so it cannot take another src')))
    const info: AnimationInfo = {
      width,
      height,
      frameRate,
      firstFrame,
      lastFrame,
      duration: (lastFrame - firstFrame) / frameRate,
      markers: [],
      themes: [],
      settings: { autoplay: false, loop: false, speed: 1, direction: 1, bounce: false },
      background: undefined,
      warnings: [],
      ...more,
    }
    const h = this.lend(data, (ptr) => this.x.tn_load(ptr, data.length))
    if (!h) throw new EngineError('Out of memory')
    return this.open({ h, info, said: new Set(), ...film }, data)
  }

  /** Reads a file. images.ts does that otherwise. */
  protected read(stream: ReadableStream): Promise<Opened> {
    return whole(stream)
  }

  /** What else belongs to an animation. */
  protected open(film: Film, _data: Uint8Array<ArrayBuffer>): F {
    return film as F
  }

  unload({ h }: F) {
    this.x.tn_unload(h)
  }

  /** Throws if a trap has taken the animation. */
  info({ h, info }: F) {
    if (this.x.tn_command(h, NO_COMMAND, 0, 0) === -1) throw new LostError()
    return info
  }

  view({ h }: F, width: number, height: number, fit: number, x: number, y: number, unit: number) {
    check(this.x.tn_view(h, width, height, fit, x, y, unit, this.scratch, 6))
  }

  command({ h }: F, cmd: number, a = 0, b = 0) {
    check(this.x.tn_command(h, cmd, a, b))
  }

  /** Nothing to set is nothing to miss. */
  slot(film: F, _: string, json: string) {
    if (json) this.#cannot(film, 'setSlot()')
  }

  theme(film: F, name: string) {
    if (name) this.#cannot(film, 'themes')
  }

  #cannot({ said }: F, what: string) {
    if (said.has(what)) return
    said.add(what)
    throw instead(`A compiled animation has no ${what}`)
  }

  tick({ h }: F, now: number): number {
    const bits = check(this.x.tn_tick(h, now, this.scratch, 2))
    ;[this.frame, this.loops] = this.numbers(2) as unknown as [number, number]
    return bits
  }

  render({ h }: F, fresh: boolean, px: number, size: number): boolean {
    const changed = check(this.x.tn_render(h, +fresh, px, size, this.scratch, 4))
    this.rect.set(new Int32Array(this.x.memory.buffer, this.scratch, 4))
    return !!changed
  }

  /** The first numbers of the last answer. */
  protected numbers(count: number) {
    return new Float32Array(this.x.memory.buffer, this.scratch, count).slice()
  }

  protected lend<T>(data: Uint8Array | Uint8ClampedArray, use: (ptr: number) => T): T {
    const size = data.length || 1
    const ptr = this.alloc(size)
    this.bytes.set(data, ptr)
    const result = use(ptr)
    this.free(ptr, size)
    return result
  }
}
