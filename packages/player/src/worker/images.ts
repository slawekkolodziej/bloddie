/** The images of an animation. Loaded only once a file has some. */
import { dataUri } from './data-uri.ts'
import { Text, type Engine } from './engine.ts'

/**
 * Decoded pixels an animation may keep, 64 MB of them. Of 143 files with images from websites 11 have more, up to
 * 473 MB, mostly screenshots that are shown at a fraction of their size.
 */
const MAX_PIXELS = 1 << 24

async function download(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response
}

async function decode(source: string | Blob, base: string | undefined, width: number, height: number, shrink: number): Promise<ImageData> {
  const blob =
    typeof source !== 'string' ? source
    : source.startsWith('data:') ? dataUri(source)
    : await (await download(new URL(source, base).href)).blob()
  const bitmap = await createImageBitmap(blob)
  // Never more pixels than the file says the image is shown at.
  const scale = Math.min(1, Math.max(width / bitmap.width, height / bitmap.height) || 1) * shrink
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

/** Text never starts with this byte. */
const isCompiled = (file: Uint8Array) => file[0] === 0xb1

/** Where an image comes from. One that is embedded in the JSON is read from `file`: the engine only says where. */
function sourceOf(engine: Engine, id: number, index: number, file: Uint8Array) {
  const { text, a, b } = engine.text(id, Text.Image, index)
  const [, , at, length] = new Uint32Array(engine.numbers(4).buffer)
  if (!length) return { source: text, width: a, height: b }
  const bytes = file.subarray(at, at! + length)
  // Compiled animations have the image itself there. The browser sees what kind it is.
  if (isCompiled(file)) return { source: new Blob([bytes as Uint8Array<ArrayBuffer>]), width: a, height: b }
  const source = new TextDecoder().decode(bytes)
  return { source: source.includes('\\') ? (JSON.parse(`"${source}"`) as string) : source, width: a, height: b }
}

/** Decodes every image of an animation loaded from `file`. One that fails is left out and answered as a warning. */
export async function supplyImages(
  engine: Engine, id: number, count: number, file: Uint8Array, base: string | undefined, alive: () => boolean,
) {
  const warnings: string[] = []
  const images = Array.from({ length: count }, (_, index) => sourceOf(engine, id, index, file))
  const shrink = Math.min(1, Math.sqrt(MAX_PIXELS / images.reduce((sum, { source, width, height }) => sum + (source ? Math.min(width * height, 2 * MAX_PIXELS) : 0), 0)))
  await Promise.all(
    images.map(async ({ source, width, height }, index) => {
      if (!source) return
      try {
        const image = await decode(source, base, width, height, shrink)
        if (alive()) give(engine, id, index, image)
      } catch (error) {
        warnings.push(`Image ${index} was skipped: ${(error as Error).message}`)
      }
    }),
  )
  return warnings
}
