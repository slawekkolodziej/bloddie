import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { readLottie } from "../corpus.ts"
import { Engine } from "../engine.ts"
import { drawWithGlyphs, glyphPainter } from "../glyphs.ts"
import { imageSupplier } from "../images.ts"
import type { RenderJob, RenderResult } from "../oracles.ts"
import { CORPUS, ENGINE_WASM, ensureDir } from "../paths.ts"
import { Fatal, serveJobs } from "../pool.ts"
import { encodePng } from "../skia.ts"

const engine = new Engine(new WebAssembly.Module(readFileSync(ENGINE_WASM)))

serveJobs<RenderJob, RenderResult>(async ({ path, size, frames, outDir }) => {
  try {
    const animation = engine.load(readFileSync(join(CORPUS, path)))
    const lottie = readLottie(path)
    const painter = await glyphPainter(lottie, (lottie.fonts?.list ?? []).map((font) => font.fFamily))
    animation.resize(size)
    const warnings: string[] = []
    const supply = imageSupplier(animation, path, warnings)
    ensureDir(outDir)
    for (const frame of frames) {
      await supply(frame)
      const pixels = drawWithGlyphs(animation, frame, painter)
      writeFileSync(join(outDir, `${frame}.png`), await encodePng(pixels, size.w, size.h))
    }
    animation.unload()
    return { warnings }
  } catch (e) {
    // Later files get a new instance, so one trap is one failure.
    if (e instanceof WebAssembly.RuntimeError) throw new Fatal(`trap: ${e.message}`)
    throw e
  }
})
