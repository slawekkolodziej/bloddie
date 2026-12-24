import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import type { CanvasKit as Kit } from "canvaskit-wasm"
import canvaskit from "canvaskit-wasm/full"
import { externalImages, readLottie } from "../corpus.ts"
import { fontFiles } from "../fonts.ts"
import { packageFile, type RenderJob, type RenderResult } from "../oracles.ts"
import { CORPUS, ensureDir } from "../paths.ts"
import { Fatal, serveJobs } from "../pool.ts"

// Skia's complaints end up in the console. The module binds these when it loads.
const log: string[] = []
console.log = console.warn = console.error = (...line: unknown[]) => void log.push(line.join(" "))
const bin = dirname(packageFile("canvaskit-wasm", "bin/full/canvaskit.js"))
// The package describes its CommonJS export as an ES default.
const init = canvaskit as unknown as (options: object) => Promise<Kit>
const loading = init({
  locateFile: (file: string) => join(bin, file),
})

serveJobs<RenderJob, RenderResult>(async ({ path, inPoint, size, frames, outDir }) => {
  const CanvasKit = await loading
  log.length = 0
  const lottie = readLottie(path)
  const assets: Record<string, ArrayBuffer> = {}
  for (const image of externalImages(path, lottie)) {
    if (existsSync(join(CORPUS, image.path))) assets[image.name] = bytes(join(CORPUS, image.path))
  }
  for (const font of fontFiles(lottie)) assets[font.name] = bytes(font.file)
  try {
    const animation = CanvasKit.MakeManagedAnimation(JSON.stringify(lottie), assets)
    if (!animation) throw new Error(`Skottie refused the file. ${log.join(" ")}`.trim())
    const surface = CanvasKit.MakeSurface(size.w, size.h)!
    const canvas = surface.getCanvas()
    ensureDir(outDir)
    for (const frame of frames) {
      canvas.clear(CanvasKit.TRANSPARENT)
      animation.seekFrame(frame - inPoint)
      animation.render(canvas, CanvasKit.LTRBRect(0, 0, size.w, size.h))
      surface.flush()
      const image = surface.makeImageSnapshot()
      writeFileSync(join(outDir, `${frame}.png`), image.encodeToBytes()!)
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
