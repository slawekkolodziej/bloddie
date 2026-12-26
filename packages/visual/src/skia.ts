import { dirname, join } from "node:path"
import type { CanvasKit as Kit, Image } from "canvaskit-wasm"
import canvaskit from "canvaskit-wasm/full"
import canvaskitWithMotionBlur from "canvaskit-with-motion-blur/full"
import type { Size } from "./corpus.ts"
import type { EngineImage, ImageWant } from "./engine.ts"
import { packageFile, WITH_MOTION_BLUR } from "./oracles.ts"
import { Spent } from "./pool.ts"

// The package describes its CommonJS export as an ES default.
type Init = (options: object) => Promise<Kit>

const kits = new Map<string, Promise<Kit>>()
function start(name: string, init: unknown): Promise<Kit> {
  const bin = dirname(packageFile(name, "bin/full/canvaskit.js"))
  if (!kits.has(name)) kits.set(name, (init as Init)({ locateFile: (file: string) => join(bin, file) }))
  return kits.get(name)!
}

export const skia = (): Promise<Kit> => start("canvaskit-wasm", canvaskit)
/** The last version that draws motion blur. */
export const skiaWithMotionBlur = (): Promise<Kit> => start(WITH_MOTION_BLUR, canvaskitWithMotionBlur)

/** What Skia makes. Out of memory it answers null, or trips over a null of its own. */
export function made<T>(make: () => T | null): T {
  let answer: T | null
  try {
    answer = make()
  } catch (e) {
    throw new Spent(`Skia: ${(e as Error).message}`)
  }
  if (!answer) throw new Spent("Skia gave no picture")
  return answer
}

const straight = (k: Kit, w: number, h: number) => ({
  width: w, height: h, colorType: k.ColorType.RGBA_8888, alphaType: k.AlphaType.Unpremul, colorSpace: k.ColorSpace.SRGB,
})

/**
 * Node can't decode images, and the browser that does it for the player isn't here. This does what
 * packages/player/src/worker/images.ts has the browser do: crop to the declared shape, shrink to the size shown.
 */
export async function decodeImage(bytes: Uint8Array, { shown, declared }: ImageWant): Promise<EngineImage> {
  const k = await skia()
  const image = k.MakeImageFromEncoded(bytes)
  if (!image) throw new Error("not a readable image")
  let [cw, ch] = [image.width(), image.height()]
  const scale = Math.min(cw / declared.w, ch / declared.h)
  if (scale < Infinity) [cw, ch] = [Math.max(1, Math.round(declared.w * scale)), Math.max(1, Math.round(declared.h * scale))]
  const [x, y] = [(image.width() - cw) >> 1, (image.height() - ch) >> 1]
  const [w, h] = [Math.min(cw, shown.w || cw), Math.min(ch, shown.h || ch)]
  let surface = k.MakeSurface(cw, ch)!
  surface.getCanvas().drawImage(image, -x, -y)
  image.delete()
  while (cw > w || ch > h) {
    const [nw, nh] = [Math.max(w, cw >> 1), Math.max(h, ch >> 1)]
    // A surface has straight alpha here, and its snapshot would mix the black of clear pixels into the edges.
    const info = { ...straight(k, cw, ch), alphaType: k.AlphaType.Premul }
    const from = k.MakeImage(info, surface.getCanvas().readPixels(0, 0, info) as Uint8Array, cw * 4)!
    const next = k.MakeSurface(nw, nh)!
    next.getCanvas().drawImageRectOptions(from, k.XYWHRect(0, 0, Math.min(cw, nw * 2), Math.min(ch, nh * 2)), k.XYWHRect(0, 0, nw, nh), k.FilterMode.Linear, k.MipmapMode.None)
    from.delete()
    surface.delete()
    surface = next
    ;[cw, ch] = [nw, nh]
  }
  const rgba = surface.getCanvas().readPixels(0, 0, straight(k, w, h)) as Uint8Array
  surface.delete()
  return { w, h, rgba }
}

/**
 * The picture at a `detail`th of its size, as PNG. Averages colors as they are blended, in sRGB with premultiplied
 * alpha, so that a pixel gets what the shapes in it cover.
 */
export async function averaged(k: Kit, image: Image, { w, h }: Size, detail: number): Promise<Uint8Array> {
  const [width, height] = [w * detail, h * detail]
  if (image.width() !== width || image.height() !== height) throw new Error(`drew ${image.width()}x${image.height()} instead of ${width}x${height}`)
  const large = made(() => image.readPixels(0, 0, { ...straight(k, width, height), alphaType: k.AlphaType.Premul })) as Uint8Array
  const sums = new Uint32Array(w * h * 4)
  for (let y = 0, i = 0; y < height; y++) {
    const row = Math.floor(y / detail) * w * 4
    for (let x = 0; x < width; x++, i += 4) {
      const to = row + Math.floor(x / detail) * 4
      for (let c = 0; c < 4; c++) sums[to + c]! += large[i + c]!
    }
  }
  const rgba = new Uint8Array(sums.length)
  const full = 255 * detail * detail
  for (let i = 0; i < sums.length; i += 4) {
    const alpha = sums[i + 3]!
    if (!alpha) continue
    for (let c = 0; c < 3; c++) rgba[i + c] = Math.min(255, Math.round((sums[i + c]! * 255) / alpha))
    rgba[i + 3] = Math.max(1, Math.round((alpha * 255) / full))
  }
  return encodePng(rgba, w, h)
}

export async function encodePng(rgba: Uint8Array, w: number, h: number): Promise<Uint8Array> {
  const k = await skia()
  const image = made(() => k.MakeImage(straight(k, w, h), rgba, w * 4))
  const png = made(() => image.encodeToBytes())
  image.delete()
  return png
}
