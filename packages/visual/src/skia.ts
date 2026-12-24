import { dirname, join } from "node:path"
import type { CanvasKit as Kit } from "canvaskit-wasm"
import canvaskit from "canvaskit-wasm/full"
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

/** Node can't decode images, and the browser that does it for the player isn't here. */
export async function decodeImage(bytes: Uint8Array): Promise<EngineImage> {
  const k = await skia()
  const image = k.MakeImageFromEncoded(bytes)
  if (!image) throw new Error("not a readable image")
  const [w, h] = [image.width(), image.height()]
  const rgba = image.readPixels(0, 0, straight(k, w, h)) as Uint8Array
  image.delete()
  return { w, h, rgba }
}

export async function encodePng(rgba: Uint8Array, w: number, h: number): Promise<Uint8Array> {
  const k = await skia()
  const image = k.MakeImage(straight(k, w, h), rgba, w * 4)!
  const png = image.encodeToBytes()!
  image.delete()
  return png
}
