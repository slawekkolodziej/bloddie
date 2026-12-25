/** The engine for compiled animations that the browser draws. blood/tiny is only their clock then. */
import { read, type Scene } from './draw.ts'
import { Engine as Base, type Film } from './engine.ts'

export * from './engine.ts'

interface Drawn extends Film {
  scene: Scene
}

export class Engine extends Base<Drawn> {
  /** The last one that had its size set, and the matrix for that. */
  #film: Drawn | undefined
  #matrix: number[] = []

  protected override async open(film: Film, data: Uint8Array<ArrayBuffer>) {
    const scene = read(data)
    await scene.images
    return { ...film, scene }
  }

  override view(film: Drawn, ...rest: [width: number, height: number, fit: number, x: number, y: number, unit: number]) {
    super.view(film, ...rest)
    this.#film = film
    this.#matrix = [...this.numbers(6)]
  }

  /** Draws the frame of the animation that `view` was last called for. Answers false if it is on the canvas already. */
  paint(to: OffscreenCanvasRenderingContext2D, fresh: boolean, seek?: [cmd: number, a: number]): boolean {
    const film = this.#film!
    if (seek) this.command(film, ...seek)
    if (!this.render(film, fresh, 0, 0)) return false
    film.scene.draw(to, this.numbers(1)[0]!, this.#matrix)
    return true
  }
}
