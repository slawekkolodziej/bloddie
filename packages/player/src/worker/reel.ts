/** Loaded on the first `.riv` animation (compiled or translated) in the unified worker. */
import { Engine as ActingEngine, type Acting, type Exports as ReelExports } from '../../../rive/src/acting.ts'
import { run as runMachine } from '../../../rive/src/machine.ts'
import { headOf, moreOf } from '../../../tiny/src/head.ts'
import { show } from '../../../tiny/src/images.ts'
import type { Animation } from './animation.ts'
import { EngineError, type Engine, type Exports } from './engine.ts'
import type { Translated } from './translate.ts'

interface UnifiedReelExports extends Exports {
  rl_load(ptr: number, len: number, modules: number, shared: bigint): bigint
  rl_unload(h: bigint): void
  rl_image(h: bigint, index: number, w: number, height: number, rgba: number, len: number): number
  rl_view(h: bigint, w: number, height: number, fit: number, ax: number, ay: number, unit: number, mat: number, n: number): number
  rl_command(h: bigint, cmd: number, a: number, b: number): number
  rl_tick(h: bigint, now: number, out: number, n: number): number
  rl_render(h: bigint, fresh: number, px: number, len: number, rect: number, n: number): number
  rl_machine(h: bigint, op: number, a: number, b: number, out: number, n: number): number
}

function adapt(exports: Exports, mask: number, shared: bigint): ReelExports {
  const x = exports as UnifiedReelExports
  return {
    memory: x.memory,
    blood_alloc: x.blood_alloc,
    blood_free: x.blood_free,
    tn_load: (p, n) => x.rl_load(p, n, mask, shared),
    tn_unload: (h) => x.rl_unload(h),
    tn_image: (h, i, w, height, rgba, len) => x.rl_image(h, i, w, height, rgba, len),
    tn_view: (h, w, height, fit, ax, ay, unit, mat, n) => x.rl_view(h, w, height, fit, ax, ay, unit, mat, n),
    tn_command: (h, cmd, a, b) => x.rl_command(h, cmd, a, b),
    tn_tick: (h, now, out, n) => x.rl_tick(h, now, out, n),
    tn_render: (h, fresh, px, len, rect, n) => x.rl_render(h, fresh, px, len, rect, n),
    tn_machine: (h, op, a, b, out, n) => x.rl_machine(h, op, a, b, out, n),
  }
}

const wrap = (reel: ActingEngine): Engine =>
  Object.assign(reel, {
    images: Promise.resolve({ show }),
    async startMachine(animation: Animation) {
      return runMachine(animation)
    },
  }) as unknown as Engine

export function reader(exports: Exports, mask: number, shared: bigint): Engine {
  return wrap(new ActingEngine(adapt(exports, mask, shared)))
}

/** Reader for one raw `.riv` file that `translate.ts` just compiled into a program. */
export function translated(exports: Exports, program: Translated, shared: bigint): Engine {
  const reel = new ActingEngine(adapt(exports, program.need, shared))
  const load = async (): Promise<Acting> => {
    const { data, album, warnings, loops, speed, bounce } = program
    const h = reel.lend(data, (p) => (exports as UnifiedReelExports).rl_load(p, data.length, program.need, shared))
    if (!h) throw new EngineError('Invalid Rive program')
    const { width, height, fps: frameRate, first: firstFrame, last: lastFrame, streams } = headOf(data)
    const { machine: names } = moreOf(data.subarray(streams[4]))
    const images = album.map(({ index }) => [index, 0, 1])
    return {
      h,
      names,
      recordings: program.recordings,
      said: new Set<string>(),
      info: {
        width,
        height,
        frameRate,
        firstFrame,
        lastFrame,
        duration: (lastFrame - firstFrame) / frameRate,
        preview: { build: program.build, mask: program.mask },
        markers: [],
        themes: [],
        warnings,
        background: undefined,
        ...(images.length && { images }),
        settings: { autoplay: false, loop: !loops, speed: 1, direction: speed < 0 ? -1 : 1, bounce: !!bounce, stateMachine: !!names },
      },
      file: { part: async (i: number) => album[i]!.bytes, stop: () => {}, got: 0, since: 0 },
      start: 0,
      at: 0,
      until: images.length ? 0 : Infinity,
      waits: !!images.length,
    } as Acting
  }
  return wrap(Object.assign(reel, { load }))
}
