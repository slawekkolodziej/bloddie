/** The engine for programs that the browser draws: blood/reel says what, as packages/tiny/src/canvas.ts has it for flat files. */
import { check } from '../../player/src/worker/engine.ts'
import type { Film } from '../../tiny/src/engine.ts'
import { Engine as Base, type Acting, type Exports as Common } from './acting.ts'
import { draw } from './sheet.ts'

export * from './acting.ts'

interface Exports extends Common {
  tn_sheet(h: bigint, out: number, n: number): number
}
interface Drawn extends Acting {
  paths?: Path2D[]
}

export class Engine extends Base {
  /** The last one that had its size set. */
  film: Drawn | undefined
  #ptr = 0
  #room = 0

  override view(film: Drawn, ...rest: [width: number, height: number, fit: number, x: number, y: number, unit: number]) {
    super.view(film, ...rest)
    this.film = film
  }

  /** Draws the frame of the animation that `view` was last called for. Answers false if it is on the canvas already. */
  paint(to: OffscreenCanvasRenderingContext2D, fresh: boolean, seek?: [cmd: number, a: number]): boolean {
    const film = this.film!
    if (seek) this.command(film as Film as Acting, ...seek)
    if (!this.render(film, fresh, 0, 0)) return false
    const x = this.x as Exports
    let n = check(x.tn_sheet(film.h, this.#ptr, this.#room))
    if (n > this.#room) {
      if (this.#room) this.free(this.#ptr, this.#room * 4)
      this.#ptr = this.alloc((this.#room = n * 2) * 4)
      n = check(x.tn_sheet(film.h, this.#ptr, this.#room))
    }
    draw(to, new Uint32Array(this.bytes.buffer, this.#ptr, n), (film.paths ??= []))
    return true
  }
}
