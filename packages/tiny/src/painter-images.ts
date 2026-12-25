/** The animation of painter.ts for files with images, some of which may still be on their way. */
import type { Engine } from './canvas-images.ts'
import type { Streamed } from './images.ts'
import { Animation as Base } from './painter.ts'

export class Animation extends Base {
  override draw(): boolean {
    const engine = this.engine as unknown as Engine
    this.fit(this.engine!)
    const film = engine.film as unknown as Streamed
    // Before anything is drawn, as another size clears the canvas. A still can be any frame.
    if (this.width && (this.stills.length ? film.until < Infinity : engine.lacking(film))) return (this.dirty = false)
    return super.draw()
  }
}
