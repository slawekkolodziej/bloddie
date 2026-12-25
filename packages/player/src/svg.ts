/** An image can be much larger than the canvas it is seen on, and there is no file with a last pixel. */
const MAX_PIXELS = 4e6

/**
 * Draws SVG images for the worker, where no browser decodes them. Loaded only once a file has some.
 *
 * They are drawn as an `<img>` does it, so nothing in them runs or loads anything. From a `data:` URL, not one of a blob:
 * after a drawing with HTML in it Chromium and Safari would not let the canvas be read, and a page's security policy is
 * more likely to allow it.
 */
export function serve(port: MessagePort) {
  port.onmessage = async ({ data: [file, ...size] }: MessageEvent<[Blob, ...number[]]>) => {
    const image = new Image()
    try {
      image.src = await new Promise<string>((done) => {
        const reader = new FileReader()
        reader.onload = () => done(reader.result as string)
        reader.readAsDataURL(file)
      })
      await image.decode()
      const { width, height } = image
      // Its own size, if the animation has none for it.
      let [w, h] = (size[0] ? size : [width, height]) as [number, number]
      const less = Math.min(1, Math.sqrt(MAX_PIXELS / (w * h)))
      w = Math.ceil(w * less) || 1
      h = Math.ceil(h * less) || 1
      const canvas = new OffscreenCanvas(w, h)
      // Fills the size and is cropped to it, like all images.
      const scale = Math.max(w / width, h / height) || 0
      const context = canvas.getContext('2d', { willReadFrequently: true })!
      context.drawImage(image, (w - width * scale) / 2, (h - height * scale) / 2, width * scale, height * scale)
      // In Firefox an ImageBitmap gets lost on its way through a port to a worker.
      const { data } = context.getImageData(0, 0, w, h)
      port.postMessage({ width: w, height: h, data }, [data.buffer])
    } catch (error) {
      port.postMessage(error)
    }
    port.close()
  }
}
