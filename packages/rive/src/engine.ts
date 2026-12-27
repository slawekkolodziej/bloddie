/** Stands in for the engine.ts of packages/tiny where files are not compiled: blood/reel translates them itself, and says what they are. */
import type { AnimationInfo } from '../../player/src/types.ts'
import { check } from '../../player/src/worker/engine.ts'
import { EngineError } from '../../tiny/src/engine.ts'
import { extend } from './load-live.ts'
import { Do, Engine as Compiled, type Acting, type Exports as Common } from './acting.ts'

export * from './acting.ts'

export interface Exports extends Common {
  /** As `tn_load`, but answers which parts are missing, if it needs some that are not `there`: see `parts` in load-live.ts. */
  tn_open(data: number, len: number, there: number): bigint
  tn_info(h: bigint, out: number, n: number): number
  tn_why(data: number, len: number, out: number, n: number): number
  tn_album(h: bigint, data: number, len: number, out: number, n: number): number
}

/** Images that a file may show. */
const MOST = 1000

export class Engine extends Compiled {
  #there = 0

  /** Why a file cannot be played, or only without its state machine. */
  #why(data: Uint8Array) {
    const x = this.x as Exports
    const out = this.alloc(500)
    const length = this.lend(data, (ptr) => x.tn_why(ptr, data.length, out, 500))
    const why = new TextDecoder().decode(this.bytes.slice(out, out + length))
    this.free(out, 500)
    return why
  }

  /** Where in the file the images are that it shows. */
  #album(h: bigint, data: Uint8Array) {
    const out = this.alloc(MOST * 12)
    const count = this.lend(data, (ptr) => check((this.x as Exports).tn_album(h, ptr, data.length, out, MOST * 3)))
    const all = new Uint32Array(this.bytes.buffer, out, MOST * 3).slice(0, count * 3)
    this.free(out, MOST * 12)
    return Array.from({ length: all.length / 3 }, (_, i) => all.subarray(i * 3, i * 3 + 3) as unknown as [index: number, at: number, length: number])
  }

  override async load(data: Uint8Array): Promise<Acting> {
    const x = this.x as Exports
    const open = () => this.lend(data, (ptr) => x.tn_open(ptr, data.length, this.#there))
    let h = open()
    if (h && h < 16n) {
      await extend(x, Number(h))
      this.#there |= Number(h)
      h = open()
    }
    if (!h) throw new EngineError(`This .riv file can't be played: ${this.#why(data)}`)
    const has = check(x.tn_info(h, this.scratch, 5))
    const [width, height, frameRate, firstFrame, lastFrame] = this.numbers(5) as unknown as [number, number, number, number, number]
    const info: AnimationInfo = {
      width, height, frameRate, firstFrame, lastFrame,
      duration: (lastFrame - firstFrame) / frameRate,
      markers: [], themes: [], background: undefined, warnings: has ? [] : [this.#why(data)].filter(Boolean),
      settings: { autoplay: false, loop: false, speed: 1, direction: 1, bounce: false, stateMachine: !!has },
    }
    const album = this.#album(h, data)
    // As packages/tiny/src/images.ts wants it, for which a file has nothing but images, each of them one long.
    const images = album.map(([index], i) => [index, 0, 1])
    const part = async (i: number) => data.slice(album[i]![1], album[i]![1] + album[i]![2])
    const film = {
      h, info: { ...info, ...(images.length && { images }) }, said: new Set<string>(),
      file: { part, stop: () => {}, got: 0, since: 0 }, start: 0, at: 0, until: images.length ? 0 : Infinity, waits: !!images.length,
    } as Acting
    if (has) {
      const [words] = this.ask(film, Do.Names, (has + 3) >> 2)
      film.names = JSON.parse(new TextDecoder().decode(new Uint8Array(words.buffer, 0, has)))
    }
    return film
  }
}
