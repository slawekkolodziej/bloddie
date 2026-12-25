/** The player's animation, but on a canvas that the browser draws: there are no pixels to keep and to copy. */
import { Animation as Base, cpuCanvas } from '../../player/src/worker/animation.ts'
import type { Engine } from './canvas.ts'

export class Animation extends Base {
  static override ahead = false
  /** The browser draws later and elsewhere. */
  override measured = false

  override draw(): boolean {
    this.dirty = false
    const engine = this.engine as unknown as Engine
    this.fit(this.engine!)
    const { width, height, surface, stills } = this
    // First, as another size would clear the canvas.
    if (!width || !engine.goes(stills[0])) return false
    const { canvas } = surface
    const context = (surface.context ??= canvas.getContext('2d', { willReadFrequently: cpuCanvas })!)
    const fresh = !this.painted || canvas.width !== width || canvas.height !== height
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    this.painted = true
    if (!stills.length) return engine.paint(context, fresh)
    // The first that is not blank, or else the first.
    for (const still of [...stills, stills[0]!]) {
      if (!engine.goes(still)) return false
      engine.paint(context, true)
      if (new Uint32Array(context.getImageData(0, 0, width, height).data.buffer).some(Boolean)) break
    }
    this.stills = []
    this.tick(0)
    return true
  }
}
