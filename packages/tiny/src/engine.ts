/**
 * Stands in for the player's engine.ts in the workers for compiled animations: the same face over blood/tiny, whose
 * clock is that of the engine. raster.ts and canvas.ts add what draws.
 */
import type { AnimationInfo } from '../../player/src/types.ts'
import { check, EngineError, LostError } from '../../player/src/worker/engine.ts'
import { headOf } from './head.ts'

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

/** An animation, which the player keeps where it has a number of the engine's. */
export interface Film {
  h: bigint
  info: AnimationInfo
}

export class Engine<F extends Film = Film> {
  readonly rect = new Int32Array(4)
  frame = 0
  loops = 0
  // Compiled animations wait for nothing and lack nothing.
  readonly waits = 0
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

  async load(packed: Uint8Array): Promise<F> {
    const stream = new Response(packed as BlobPart as BodyInit).body!.pipeThrough(new DecompressionStream('deflate-raw'))
    const data = new Uint8Array(await new Response(stream).arrayBuffer().catch(() => Promise.reject(new EngineError('This page only plays what was compiled for it. Its build has to use render="engine" for other files'))))
    const { width, height, fps: frameRate, first: firstFrame, last: lastFrame, images, more } = headOf(data)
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
    return this.open({ h, info }, data, images)
  }

  /** What has to be there before the first frame can be drawn. */
  protected async open(film: Film, _data: Uint8Array<ArrayBuffer>, _images: (Blob | undefined)[]): Promise<F> {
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

  /** No file with slots or themes is compiled, so this says what the engine says about those a file does not have. */
  slot() {
    check(-5)
  }

  theme(_: F, name: string) {
    if (name) check(-5)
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
