import { readFileSync } from "node:fs"
import { findImage } from "./corpus.ts"
import type { Animation } from "./engine.ts"
import { isFirstJob, Spent } from "./pool.ts"
import { decodeImage } from "./skia.ts"

/**
 * Plays the browser's part for images. The answer gives the engine what it wants for a frame. A picture that
 * is missing or that nothing here can decode is left out, as players do, and ends up in `warnings`. Skia fails in the same way
 * when it runs out of memory, so only a new process has the last word on that.
 */
export function imageSupplier(animation: Animation, path: string, warnings: string[]): (frame: number) => Promise<void> {
  const sources = animation.imageSources()
  return async (frame) => {
    if (!sources.length) return
    // It has to ask once for the engine to wait for what is missing.
    let wants = animation.imageWants()
    animation.draw(frame, true)
    for (wants.push(...animation.imageWants()); wants.length; wants = animation.imageWants()) {
      for (const want of wants) {
        const source = sources[want.index]!
        const inline = /^data:[^,]*;base64,/.exec(source)
        const { file } = inline ? {} : findImage(path, source)
        try {
          if (!inline && !(source && file)) throw new Error(`missing: ${source.slice(0, 200)}`)
          const bytes = inline ? Buffer.from(source.slice(inline[0].length), "base64") : readFileSync(file!)
          const image = await decodeImage(bytes, want).catch((e) => {
            throw isFirstJob() ? e : new Spent(`Skia: ${(e as Error).message}`)
          })
          animation.supply(want.index, image)
        } catch (e) {
          if (e instanceof Spent || e instanceof WebAssembly.RuntimeError) throw e
          animation.lose(want.index)
          warnings.push(`image ${want.index}: ${(e as Error).message}`)
        }
      }
    }
  }
}
