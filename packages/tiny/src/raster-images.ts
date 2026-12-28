/** The engine for files with images. */
import { Engine as Base, type Film } from './engine.ts'
import { withImages } from './images.ts'

export * from './engine.ts'

export class Engine extends withImages(Base) {
  override pixels(image: ImageBitmap) {
    const { width, height } = image
    const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!
    context.drawImage(image, 0, 0)
    image.close()
    const pixels = context.getImageData(0, 0, width, height)
    // Safari has a limit for all canvases together, and counts this one until it is collected.
    context.canvas.width = 0
    return pixels
  }

  override put(film: Film, index: number, { width, height, data }: ImageData) {
    this.lend(data, (ptr) => this.x.tn_image(film.h, index, width, height, ptr, data.length))
  }
}
