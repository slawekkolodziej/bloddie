/** Downloads: the engine, the animations and their images. */
import { Text, type Engine, type Exports } from './engine.ts'

/** The smallest module that uses a SIMD instruction. */
const simd = [0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]

let compiled: WebAssembly.Module | undefined

async function get(url: string, init?: RequestInit) {
  const response = await fetch(url, init)
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response
}

/** A new engine instance. The download and compilation happen once. */
export async function instantiate(url: string): Promise<Exports> {
  if (!WebAssembly.validate(new Uint8Array(simd))) throw new Error('This browser has no WebAssembly SIMD')
  if (!compiled) {
    const response = await get(url)
    // Compiling while downloading needs the right content type, which not every static host sends.
    compiled = /^application\/wasm/.test(response.headers.get('content-type') ?? '')
      ? await WebAssembly.compileStreaming(response)
      : await WebAssembly.compile(await response.arrayBuffer())
  }
  return (await WebAssembly.instantiate(compiled)).exports as unknown as Exports
}

interface File {
  users: number
  bytes: Promise<Uint8Array>
}

const files = new Map<string, File>()

/** The bytes at a URL, downloaded once for all animations that hold them. Pair with `release`. */
export function acquire(url: string): File {
  let file = files.get(url)
  if (!file) {
    file = { users: 0, bytes: get(url).then(async (response) => new Uint8Array(await response.arrayBuffer())) }
    files.set(url, file)
    // The next animation tries again.
    file.bytes.catch(() => files.delete(url))
  }
  file.users++
  return file
}

export function release(url: string, file: File) {
  if (!--file.users && files.get(url) === file) files.delete(url)
}

/** `fetch` of a data URI is subject to connect-src, so they are decoded by hand. */
export function dataUri(uri: string): Blob {
  const comma = uri.indexOf(',')
  const head = uri.slice(5, comma)
  const body = uri.slice(comma + 1)
  const text = /;base64/i.test(head) ? atob(body) : decodeURIComponent(body)
  return new Blob([Uint8Array.from(text, (c) => c.charCodeAt(0))], { type: head.split(';')[0]! })
}

async function decode(source: string, base: string | undefined, width: number, height: number): Promise<ImageData> {
  const blob = source.startsWith('data:')
    ? dataUri(source)
    : await (await get(new URL(source, base).href, { signal: AbortSignal.timeout(10_000) })).blob()
  const bitmap = await createImageBitmap(blob)
  // Never more pixels than the file says the image is shown at.
  const scale = Math.min(1, Math.max(width / bitmap.width, height / bitmap.height) || 1)
  const canvas = new OffscreenCanvas(Math.ceil(bitmap.width * scale), Math.ceil(bitmap.height * scale))
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return context.getImageData(0, 0, canvas.width, canvas.height)
}

/** Decodes every image of an animation. One that fails is left out and answered as a warning. */
export async function loadImages(engine: Engine, id: number, count: number, base: string | undefined, alive: () => boolean) {
  const warnings: string[] = []
  await Promise.all(
    Array.from({ length: count }, async (_, index) => {
      const { text, a, b } = engine.text(id, Text.Image, index)
      if (!text) return
      try {
        const image = await decode(text, base, a, b)
        if (alive()) engine.image(id, index, image)
      } catch (error) {
        warnings.push(`Image ${index} was skipped: ${(error as Error).message}`)
      }
    }),
  )
  return warnings
}
