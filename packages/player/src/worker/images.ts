/** The images of an animation. Loaded only once a file has some. */
import { dataUri } from './data-uri.ts'
import { Text, type Engine } from './engine.ts'

async function download(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response
}

async function decode(source: string, base: string | undefined, width: number, height: number): Promise<ImageData> {
  const blob = source.startsWith('data:')
    ? dataUri(source)
    : await (await download(new URL(source, base).href)).blob()
  const bitmap = await createImageBitmap(blob)
  // Never more pixels than the file says the image is shown at.
  const scale = Math.min(1, Math.max(width / bitmap.width, height / bitmap.height) || 1)
  const canvas = new OffscreenCanvas(Math.ceil(bitmap.width * scale), Math.ceil(bitmap.height * scale))
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

function give(engine: Engine, id: number, index: number, { width, height, data }: ImageData) {
  const code = engine.lend(data, (ptr) => engine.ask((x, h) => x.bl_image(h, id, index, width, height, ptr, data.length)))
  if (code < 0) throw new Error(`engine error ${code}`)
}

/** Decodes every image of an animation. One that fails is left out and answered as a warning. */
export async function supplyImages(engine: Engine, id: number, count: number, base: string | undefined, alive: () => boolean) {
  const warnings: string[] = []
  await Promise.all(
    Array.from({ length: count }, async (_, index) => {
      const { text, a, b } = engine.text(id, Text.Image, index)
      if (!text) return
      try {
        const image = await decode(text, base, a, b)
        if (alive()) give(engine, id, index, image)
      } catch (error) {
        warnings.push(`Image ${index} was skipped: ${(error as Error).message}`)
      }
    }),
  )
  return warnings
}
