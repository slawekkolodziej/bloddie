import { dirname, join } from "node:path"
import type { CanvasKit as Kit } from "canvaskit-wasm"
import canvaskit from "canvaskit-wasm/full"
import type { EngineImage, ImageWant } from "./engine.ts"
import { packageFile } from "./oracles.ts"

// The package describes its CommonJS export as an ES default.
const init = canvaskit as unknown as (options: object) => Promise<Kit>
const bin = dirname(packageFile("canvaskit-wasm", "bin/full/canvaskit.js"))

let kit: Promise<Kit> | undefined
export const skia = (): Promise<Kit> => (kit ??= init({ locateFile: (file: string) => join(bin, file) }))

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

export async function encodePng(rgba: Uint8Array, w: number, h: number): Promise<Uint8Array> {
  const k = await skia()
  const image = k.MakeImage(straight(k, w, h), rgba, w * 4)!
  const png = image.encodeToBytes()!
  image.delete()
  return png
}
