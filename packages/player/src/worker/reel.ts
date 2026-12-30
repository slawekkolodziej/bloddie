/** Loaded on the first compiled `.riv` program in the unified worker. */
import { Engine as ActingEngine, type Exports as ReelExports } from '../../../rive/src/acting.ts'
import { run as runMachine } from '../../../rive/src/machine.ts'
import { show } from '../../../tiny/src/images.ts'
import type { Animation } from './animation.ts'
import type { Engine, Exports } from './engine.ts'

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

export function reader(exports: Exports, mask: number, shared: bigint): Engine {
  const x = exports as UnifiedReelExports
  const adapted: ReelExports = {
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
  const reel = new ActingEngine(adapted)
  return Object.assign(reel, {
    images: Promise.resolve({ show }),
    async startMachine(animation: Animation) {
      return runMachine(animation)
    },
  }) as unknown as Engine
}
