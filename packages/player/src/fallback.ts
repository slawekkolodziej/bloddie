/** Loaded only by browsers that cannot hand a canvas to a worker. */
export function draw(canvas: HTMLCanvasElement, bitmap: ImageBitmap) {
  if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
    canvas.width = bitmap.width
    canvas.height = bitmap.height
  }
  canvas.getContext('bitmaprenderer')!.transferFromImageBitmap(bitmap)
}
