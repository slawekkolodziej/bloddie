/** The player's animation, but on a canvas that the browser draws: there are no pixels to keep and to copy. */
import { Animation as Base, cpuCanvas } from '../../player/src/worker/animation.ts'
import type { Engine } from './canvas.ts'

export class Animation extends Base {
  static override ahead = false
  /** The browser draws later and elsewhere. */
  override measured = false
  /**
   * So nothing tells it to draw fewer, and what the browser paints for it slows down the whole page: with four times as
   * many, 5 of 12 files lose frames on a fast desktop, and some take 4 GB. See docs/decisions/0003-flat-files.md.
   */
  override most = 2_073_600

  override draw(): boolean {
    this.dirty = false
    const engine = this.engine as unknown as Engine
    this.fit(this.engine!)
    const { width, height, surface, stills } = this
    if (!width) return false
    const { canvas } = surface
    const context = (surface.context ??= canvas.getContext('2d', { willReadFrequently: cpuCanvas })!)
    const fresh = !this.painted || canvas.width !== width || canvas.height !== height
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    this.painted = true
    if (!stills.length) return engine.paint(context, fresh)
    // The first that is not blank, or else the first.
    for (const still of [...stills, stills[0]!]) {
      engine.paint(context, true, still)
      if (new Uint32Array(context.getImageData(0, 0, width, height).data.buffer).some(Boolean)) break
    }
    this.stills = []
    this.tick(0)
    return true
  }
}
