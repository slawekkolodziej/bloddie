/** The engine for compiled animations that the browser draws. blood/tiny is only their clock then. */
import { read, type Scene } from './draw.ts'
import { Engine as Base, type Film } from './engine.ts'

export * from './engine.ts'

export interface Drawn extends Film {
  scene: Scene
}

export class Engine extends Base<Drawn> {
  /** The last one that had its size set, and the matrix for that. */
  protected film: Drawn | undefined
  #matrix: number[] = []

  protected override open(film: Film, data: Uint8Array<ArrayBuffer>) {
    return { ...film, scene: read(data) }
  }

  override view(film: Drawn, ...rest: [width: number, height: number, fit: number, x: number, y: number, unit: number]) {
    super.view(film, ...rest)
    this.film = film
    this.#matrix = [...this.numbers(6)]
  }

  /** Goes to a frame of the animation that `view` was last called for, and answers whether that can be drawn. */
  goes(seek?: [cmd: number, a: number]) {
    if (seek) this.command(this.film!, ...seek)
    return true
  }

  /** Draws the frame that it is at. Answers false if it is on the canvas already. */
  paint(to: OffscreenCanvasRenderingContext2D, fresh: boolean): boolean {
    const film = this.film!
    if (!this.render(film, fresh, 0, 0)) return false
    film.scene.draw(to, this.numbers(1)[0]!, this.#matrix)
    return true
  }
}
