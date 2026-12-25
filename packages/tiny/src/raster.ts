/** The engine for compiled animations that blood/tiny draws. */
import { Engine as Base, type Film } from './engine.ts'

export * from './engine.ts'

export class Engine extends Base {
  protected override async open(film: Film, _: Uint8Array, images: (Blob | undefined)[]) {
    await Promise.all(
      images.map(async (blob, i) => {
        if (!blob) return
        const picture = await createImageBitmap(blob)
        const { width, height } = picture
        const context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!
        context.drawImage(picture, 0, 0)
        const { data } = context.getImageData(0, 0, width, height)
        this.lend(data, (ptr) => this.x.tn_image(film.h, i, width, height, ptr, data.length))
      }),
    )
    return film
  }
}
