import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { findImage, readLottie } from "../corpus.ts"
import { type Animation, Engine } from "../engine.ts"
import { drawWithGlyphs, glyphPainter } from "../glyphs.ts"
import type { RenderJob, RenderResult } from "../oracles.ts"
import { CORPUS, ENGINE_WASM, ensureDir } from "../paths.ts"
import { Fatal, serveJobs } from "../pool.ts"
import { decodeImage, encodePng } from "../skia.ts"

const engine = new Engine(new WebAssembly.Module(readFileSync(ENGINE_WASM)))

serveJobs<RenderJob, RenderResult>(async ({ path, size, frames, outDir }) => {
  try {
    const animation = engine.load(readFileSync(join(CORPUS, path)))
    const warnings = await supplyImages(animation, path)
    const lottie = readLottie(path)
    const painter = await glyphPainter(lottie, (lottie.fonts?.list ?? []).map((font) => font.fFamily))
    animation.resize(size)
    ensureDir(outDir)
    for (const frame of frames) {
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

/** A picture that is missing or that nothing here can decode is left out, as players do. */
async function supplyImages(animation: Animation, path: string): Promise<string[]> {
  const warnings: string[] = []
  for (const [index, source] of animation.imageSources().entries()) {
    const inline = /^data:[^,]*;base64,/.exec(source)
    const { file } = inline ? {} : findImage(path, source)
    try {
      if (inline) animation.supply(index, await decodeImage(Buffer.from(source.slice(inline[0].length), "base64")))
      else if (source && file) animation.supply(index, await decodeImage(readFileSync(file)))
      else warnings.push(`missing image ${source.slice(0, 200)}`)
    } catch (e) {
      if (e instanceof WebAssembly.RuntimeError) throw e
      warnings.push(`image ${index}: ${(e as Error).message}`)
    }
  }
  return warnings
}
