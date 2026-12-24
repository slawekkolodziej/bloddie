import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { externalImages, readLottie } from "../corpus.ts"
import { fontFiles } from "../fonts.ts"
import type { RenderJob, RenderResult } from "../oracles.ts"
import { CORPUS, ensureDir } from "../paths.ts"
import { Fatal, serveJobs } from "../pool.ts"
import { skia } from "../skia.ts"

// Skia's complaints end up in the console. The module binds these when it loads.
const log: string[] = []
console.log = console.warn = console.error = (...line: unknown[]) => void log.push(line.join(" "))

serveJobs<RenderJob, RenderResult>(async ({ path, inPoint, size, frames, outDir }) => {
  const kit = await skia()
  log.length = 0
  const lottie = readLottie(path)
  const assets: Record<string, ArrayBuffer> = {}
  for (const image of externalImages(path, lottie)) {
    if (existsSync(join(CORPUS, image.path))) assets[image.name] = bytes(join(CORPUS, image.path))
  }
  for (const font of fontFiles(lottie)) assets[font.name] = bytes(font.file)
  try {
    const animation = kit.MakeManagedAnimation(JSON.stringify(lottie), assets)
    if (!animation) throw new Error(`Skottie refused the file. ${log.join(" ")}`.trim())
    const surface = kit.MakeSurface(size.w, size.h)!
    const canvas = surface.getCanvas()
    ensureDir(outDir)
    for (const frame of frames) {
      canvas.clear(kit.TRANSPARENT)
      animation.seekFrame(frame - inPoint)
      animation.render(canvas, kit.LTRBRect(0, 0, size.w, size.h))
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
