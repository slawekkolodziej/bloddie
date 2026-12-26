import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { externalImages, readLottie } from "../corpus.ts"
import { features, MOTION_BLUR } from "../features.ts"
import { fontFiles, preferEmbedded } from "../fonts.ts"
import type { RenderJob, RenderResult } from "../oracles.ts"
import { ensureDir } from "../paths.ts"
import { Fatal, serveJobs } from "../pool.ts"
import { averaged, made, skia, skiaWithMotionBlur } from "../skia.ts"

// Skia's complaints end up in the console. The module binds these when it loads.
const log: string[] = []
console.log = console.warn = console.error = (...line: unknown[]) => void log.push(line.join(" "))

serveJobs<RenderJob, RenderResult>(async ({ path, inPoint, size, detail, frames, outDir }) => {
  const lottie = readLottie(path)
  const kit = await (features(lottie).includes(MOTION_BLUR) ? skiaWithMotionBlur : skia)()
  log.length = 0
  const assets: Record<string, ArrayBuffer> = {}
  for (const image of externalImages(path, lottie)) {
    if (image.file) assets[image.name] = bytes(image.file)
  }
  for (const font of fontFiles(lottie)) assets[font.name] = bytes(font.file)
  preferEmbedded(lottie)
  try {
    const animation = kit.MakeManagedAnimation(JSON.stringify(lottie), assets)
    if (!animation) throw new Error(`Skottie refused the file. ${log.join(" ")}`.trim())
    const surface = made(() => kit.MakeSurface(size.w * detail, size.h * detail))
    const canvas = surface.getCanvas()
    ensureDir(outDir)
    for (const frame of frames) {
      canvas.clear(kit.TRANSPARENT)
      animation.seekFrame(frame - inPoint)
      animation.render(canvas, kit.LTRBRect(0, 0, size.w * detail, size.h * detail))
      surface.flush()
      const image = surface.makeImageSnapshot()
      writeFileSync(join(outDir, `${frame}.png`), detail > 1 ? await averaged(kit, image, size, detail) : made(() => image.encodeToBytes()))
      image.delete()
    }
    animation.delete()
    surface.delete()
  } catch (e) {
    // A trap leaves the module's heap in an unknown state.
    if (e instanceof WebAssembly.RuntimeError) throw new Fatal(e.message)
    throw e
  }
  return { warnings: [...new Set(log)] }
})

function bytes(file: string): ArrayBuffer {
  return new Uint8Array(readFileSync(file)).buffer
}
