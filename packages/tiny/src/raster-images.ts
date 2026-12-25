/** The engine of raster.ts for files with images. */
import type { Film } from './engine.ts'
import { withImages } from './images.ts'
import { Engine as Raster } from './raster.ts'

export * from './engine.ts'

export class Engine extends withImages(Raster) {
  override put(film: Film, index: number, image: ImageBitmap) {
    const { width, height } = image
    const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!
    context.drawImage(image, 0, 0)
    image.close()
    const { data } = context.getImageData(0, 0, width, height)
    this.lend(data, (ptr) => this.x.tn_image(film.h, index, width, height, ptr, data.length))
  }
}
