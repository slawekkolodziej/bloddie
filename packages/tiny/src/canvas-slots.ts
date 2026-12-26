/** The engine of canvas.ts for pages that change colors. */
import { Engine as Canvas } from './canvas.ts'
import { read, type Scene } from './draw.ts'
import { withSlots } from './slots.ts'

export * from './engine.ts'

export const recolored = <T extends new (...all: any[]) => Canvas>(Base: T) =>
  class extends withSlots(Base) {
    override again = (film: { data: Uint8Array<ArrayBuffer>; scene?: Scene }) => {
      film.scene = read(film.data, film.scene!.pictures)
    }
  }
export class Engine extends recolored(Canvas) {}
