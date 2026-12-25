/** The engine of canvas.ts for pages that change colors. The build gives it no files that also have images. */
import { Engine as Canvas } from './canvas.ts'
import { read, type Scene } from './draw.ts'
import { withSlots } from './slots.ts'

export * from './engine.ts'

export class Engine extends withSlots(Canvas) {
  override again = (film: { data: Uint8Array<ArrayBuffer>; scene?: Scene }) => {
    film.scene = read(film.data)
  }
}
