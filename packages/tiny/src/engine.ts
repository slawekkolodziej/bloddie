/**
 * Stands in for the player's engine.ts in the workers for compiled animations: the same face over blood/tiny, whose
 * clock is that of the engine. As it is it draws with blood/tiny. canvas.ts lets the browser do it, images.ts adds images,
 * and slots.ts colors that change.
 */
import type { AnimationInfo } from '../../player/src/types.ts'
import { check, EngineError, FULL, LostError, Memory, type Heap } from '../../player/src/worker/engine.ts'
import { headOf, moreOf } from './head.ts'

export { EngineError, FULL, LostError, Text, Tick } from '../../player/src/worker/engine.ts'

/** Those of blood/tiny/abi.blood. */
export interface Exports extends Heap {
  tn_load(ptr: number, len: number): bigint
  tn_unload(h: bigint): void
  tn_image(h: bigint, index: number, w: number, height: number, rgba: number, len: number): number
  tn_view(h: bigint, w: number, height: number, fit: number, ax: number, ay: number, unit: number, mat: number, n: number): number
  tn_command(h: bigint, cmd: number, a: number, b: number): number
  tn_tick(h: bigint, now: number, out: number, n: number): number
  tn_render(h: bigint, fresh: number, px: number, len: number, rect: number, n: number): number
}

const NO_COMMAND = 99

/** What to write for all that only the engine can do. The worker cannot know whether it is a tag or an import, so this says both. */
export const instead = (what: string) => new EngineError(`${what}. Use the engine: add render="engine" to the tag, or import the file with "?bloddie&render=engine"`)

/** An animation, which the player keeps where it has a number of the engine's. */
export interface Film {
  h: bigint
  info: AnimationInfo
  /** What it has complained about: once is enough. */
  said: Set<string>
}

export class Engine<F extends Film = Film> extends Memory<Exports> {
  // Compiled animations lack nothing, and wait for nothing but images.
  readonly waits: boolean = false
  readonly modules = 0
  readonly needs = () => 0
  readonly extend = async () => []
  readonly lacks = () => false

  async load(packed: Uint8Array): Promise<F> {
    const stream = new Response(packed as BlobPart as BodyInit).body!.pipeThrough(new DecompressionStream('deflate-raw'))
    const { data, more, ...film } = await this.read(stream).catch(() => Promise.reject(instead('This player only plays compiled files, so it can\'t play a new src')))
    const { width, height, fps: frameRate, first: firstFrame, last: lastFrame } = headOf(data)
    const info: AnimationInfo = {
      width,
      height,
      frameRate,
      firstFrame,
      lastFrame,
      duration: (lastFrame - firstFrame) / frameRate,
      markers: [],
      themes: [],
      background: undefined,
      warnings: [],
      ...more,
      settings: { autoplay: false, loop: false, speed: 1, direction: 1, bounce: false, stateMachine: false, ...more.settings },
    }
    const h = this.lend(data, (ptr) => this.x.tn_load(ptr, data.length))
    if (!h) throw new WebAssembly.RuntimeError(FULL)
    return this.open({ h, info, said: new Set(), ...film }, data)
  }

  /** What blood/tiny takes, what of the player's `info` is not as usual, and what else the animation gets. */
  protected async read(stream: ReadableStream): Promise<{ data: Uint8Array<ArrayBuffer>; more: Partial<AnimationInfo> }> {
    const data = new Uint8Array(await new Response(stream).arrayBuffer())
    return { data, more: moreOf(data.subarray(headOf(data).streams[4])) }
  }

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
}
