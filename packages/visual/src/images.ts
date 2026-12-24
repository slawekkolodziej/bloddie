import { readFileSync } from "node:fs"
import { findImage } from "./corpus.ts"
import type { Animation } from "./engine.ts"
import { decodeImage } from "./skia.ts"

/** A picture that is missing or that nothing here can decode is left out, as players do. */
export async function supplyImages(animation: Animation, path: string): Promise<string[]> {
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
