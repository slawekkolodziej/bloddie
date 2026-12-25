/** The engine of canvas.ts for files with images. */
import { Engine as Canvas, type Drawn } from './canvas.ts'
import { withImages, type Streamed } from './images.ts'

export * from './engine.ts'

export class Engine extends withImages(Canvas) {
  override put({ scene }: Drawn & Streamed, index: number, image: ImageBitmap) {
    scene.pictures[index] = [image]
  }

  override goes(seek?: [cmd: number, a: number]) {
    super.goes(seek)
    return !this.lacking(this.film as Drawn & Streamed)
  }
}
