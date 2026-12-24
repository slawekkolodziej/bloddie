import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { type Animation, Engine } from "../engine.ts"
import type { RenderJob, RenderResult } from "../oracles.ts"
import { CORPUS, ENGINE_WASM, ensureDir } from "../paths.ts"
import { Fatal, serveJobs } from "../pool.ts"
import { decodeImage, encodePng } from "../skia.ts"

const engine = new Engine(new WebAssembly.Module(readFileSync(ENGINE_WASM)))

serveJobs<RenderJob, RenderResult>(async ({ path, size, frames, outDir }) => {
  try {
    const animation = engine.load(readFileSync(join(CORPUS, path)))
    const warnings = await supplyImages(animation, path)
    animation.resize(size)
    ensureDir(outDir)
    for (const frame of frames) {
      writeFileSync(join(outDir, `${frame}.png`), await encodePng(animation.draw(frame, true), size.w, size.h))
    }
    animation.unload()
    return { warnings }
  } catch (e) {
    // Later files get a new instance, so one trap is one failure.
    if (e instanceof WebAssembly.RuntimeError) throw new Fatal(`trap: ${e.message}`)
    throw e
  }
})

async function supplyImages(animation: Animation, path: string): Promise<string[]> {
  const warnings: string[] = []
  for (const [index, source] of animation.imageSources().entries()) {
    const inline = /^data:[^,]*;base64,/.exec(source)
    const file = join(CORPUS, dirname(path), source)
    if (inline) animation.supply(index, await decodeImage(Buffer.from(source.slice(inline[0].length), "base64")))
    else if (source && existsSync(file)) animation.supply(index, await decodeImage(readFileSync(file)))
    else warnings.push(`missing image ${source}`)
  }
  return warnings
}
