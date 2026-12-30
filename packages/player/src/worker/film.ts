/** Loaded on the first film in a worker that also plays originals. */
import { Engine as Films, type Exports as Tape } from '../../../tiny/src/raster-acts.ts'
import { show } from '../../../tiny/src/images.ts'
import type { Engine, Exports } from './engine.ts'
import type { Animation } from './animation.ts'
import { MACHINE } from './modules.ts'

export function reader(owner: Engine, exports: Exports, mask: number, shared: bigint): Engine {
  const x = exports as unknown as Tape & { tn_load(p: number, n: number, mask: number, shared: bigint): bigint }
  const films = new Films({ ...x, tn_load: (p: number, n: number) => x.tn_load(p, n, mask, shared) })
  return Object.assign(films, {
    images: Promise.resolve({ show }),
    async startMachine(animation: Animation) {
      const [missing, [{ run }, machine]] = await Promise.all([owner.extend(MACHINE), owner.acts()])
      if (missing.length) throw new Error(missing.join(', '))
      return run(animation, Promise.resolve({ exports } as unknown as WebAssembly.Instance), machine.run)
    },
  }) as unknown as Engine
}
