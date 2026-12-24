/** The same as draw.ts, but blood/tiny draws the pixels. */
import type { Scene } from './draw.ts'

type Context = OffscreenCanvasRenderingContext2D
const wasm = (self as any).TINY_WASM ?? new URL('./tiny.fx.wasm', import.meta.url)
let x: any
/** Not awaited here, or the worker would miss its first messages. */
export const ready = WebAssembly.instantiateStreaming(fetch(wasm)).then(({ instance }) => (x = instance.exports))
const room = (bytes: number): number => x.blood_alloc(Math.max(bytes, 1), 16) >>> 0
const put = (bytes: Uint8Array | Uint8ClampedArray, use: (at: number) => unknown) => {
  const at = room(bytes.length)
  new Uint8Array(x.memory.buffer).set(bytes, at)
  use(at)
  x.blood_free(at, Math.max(bytes.length, 1))
}

export function read(bytes: Uint8Array<ArrayBuffer>): Scene {
  let h = 0n
  put(bytes, (at) => (h = x.tn_load(at, bytes.length)))
  const rect = room(4096 * 4)
  const n = x.tn_info(h, rect, 4096)
  const info = [...new Float32Array(x.memory.buffer, rect, Math.min(n, 4096))]
  const [width, height, fps, first, last] = info.splice(0, 5) as [number, number, number, number, number]
  let pixels = 0
  let size = 0
  let shown: Context | undefined
  let [w, h_] = [0, 0]
  const images = Promise.all(
    Array.from({ length: info.length / 2 }, async (_, i) => {
      const at = info[i * 2]!
      if (!info[i * 2 + 1]) return
      const picture = await createImageBitmap(new Blob([bytes.subarray(at, at + info[i * 2 + 1]!)]))
      const c = new OffscreenCanvas(picture.width, picture.height).getContext('2d')!
      c.drawImage(picture, 0, 0)
      const { data } = c.getImageData(0, 0, picture.width, picture.height)
      put(data, (at) => x.tn_image(h, i, picture.width, picture.height, at, data.length))
    }),
  )
  return {
    width,
    height,
    fps,
    first,
    last,
    images,
    draw(to, frame) {
      const { width, height } = to.canvas
      const fresh = to != shown || width != w || height != h_
      if (fresh) {
        if (pixels) x.blood_free(pixels, size)
        pixels = room((size = width * height * 4))
        ;[shown, w, h_] = [to, width, height]
      }
      if (x.tn_render(h, frame, width, height, +fresh, pixels, size, rect, 4) < 1) return
      const [l, t, dw, dh] = new Int32Array(x.memory.buffer, rect, 4) as unknown as [number, number, number, number]
      to.putImageData(new ImageData(new Uint8ClampedArray(x.memory.buffer, pixels, size) as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0, l, t, dw, dh)
    },
  }
}
