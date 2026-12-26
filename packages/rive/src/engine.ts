/** Stands in for the engine.ts of packages/tiny where files are not compiled: blood/reel translates them itself, and says what they are. */
import type { AnimationInfo } from '../../player/src/types.ts'
import { check } from '../../player/src/worker/engine.ts'
import { Engine as Compiled, EngineError, type Exports as Common, type Film } from '../../tiny/src/engine.ts'

export * from '../../tiny/src/engine.ts'

export interface Exports extends Common {
  tn_info(h: bigint, out: number, n: number): number
}

export class Engine extends Compiled {
  override async load(data: Uint8Array): Promise<Film> {
    const x = this.x as Exports
    const h = this.lend(data, (ptr) => x.tn_load(ptr, data.length))
    if (!h) throw new EngineError('This .riv file is damaged, or has something that is not supported yet')
    check(x.tn_info(h, this.scratch, 5))
    const [width, height, frameRate, firstFrame, lastFrame] = this.numbers(5) as unknown as [number, number, number, number, number]
    const info: AnimationInfo = {
      width, height, frameRate, firstFrame, lastFrame,
      duration: (lastFrame - firstFrame) / frameRate,
      markers: [], themes: [], background: undefined, warnings: [],
      settings: { autoplay: false, loop: false, speed: 1, direction: 1, bounce: false, stateMachine: false },
    }
    return { h, info, said: new Set() }
  }
}
