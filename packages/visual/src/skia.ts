import { dirname, join } from "node:path"
import type { CanvasKit as Kit } from "canvaskit-wasm"
import canvaskit from "canvaskit-wasm/full"
import type { Size } from "./corpus.ts"
import type { EngineImage } from "./engine.ts"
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
 * Node can't decode images, and the browser that does it for the player isn't here. With `fit`, this does what
 * packages/player/src/worker/images.ts has the browser do: crop to the declared shape, shrink to the size shown.
 */
export async function decodeImage(bytes: Uint8Array, fit?: { declared: Size; shown: Size }): Promise<EngineImage> {
  const k = await skia()
  const image = k.MakeImageFromEncoded(bytes)
  if (!image) throw new Error("not a readable image")
  const [iw, ih] = [image.width(), image.height()]
  let [cw, ch] = [iw, ih]
  if (fit) {
    const scale = Math.min(iw / fit.declared.w, ih / fit.declared.h)
    if (scale > 0 && scale < Infinity) [cw, ch] = [Math.max(1, Math.round(fit.declared.w * scale)), Math.max(1, Math.round(fit.declared.h * scale))]
  }
  const [x, y] = [(iw - cw) >> 1, (ih - ch) >> 1]
  const [w, h] = [Math.min(cw, fit?.shown.w ?? cw), Math.min(ch, fit?.shown.h ?? ch)]
  if (w === cw && h === ch) {
    const rgba = image.readPixels(x, y, straight(k, w, h)) as Uint8Array
    image.delete()
    return { w, h, rgba }
  }
  const surface = k.MakeSurface(w, h)!
  const mipped = image.makeCopyWithDefaultMipmaps()
  surface.getCanvas().drawImageRectOptions(mipped, k.XYWHRect(x, y, cw, ch), k.XYWHRect(0, 0, w, h), k.FilterMode.Linear, k.MipmapMode.Linear)
  const rgba = surface.getCanvas().readPixels(0, 0, straight(k, w, h)) as Uint8Array
  for (const it of [mipped, image, surface]) it.delete()
  return { w, h, rgba }
}

export async function encodePng(rgba: Uint8Array, w: number, h: number): Promise<Uint8Array> {
  const k = await skia()
  const image = k.MakeImage(straight(k, w, h), rgba, w * 4)!
  const png = image.encodeToBytes()!
  image.delete()
  return png
}
