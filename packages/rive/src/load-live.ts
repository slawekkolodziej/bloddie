/** For `bloddie/riv`: its wasm is next to it. */
import { compile } from '../../player/src/download.ts'
import { compiled, once } from '../../player/src/worker/files.ts'

import * as images from '../../tiny/src/images.ts'

export * from './load.ts'
export const loadImages = async () => images
// Keep Vite from bundling the score reader into every worker.
const script = (url: URL) => import(url.href)
export const loadScore = (): Promise<typeof import('./score.ts')> => script(new URL('./riv-score.js', import.meta.url))
const near = /* @__PURE__ */ new URL('./riv.wasm', import.meta.url)
/** Text (1), layouts (2), data (4), nested artboards (8), sound (16) and the watermark (32). */
const parts = [
  /* @__PURE__ */ new URL('./riv-text.wasm', import.meta.url),
  /* @__PURE__ */ new URL('./riv-layouts.wasm', import.meta.url),
  /* @__PURE__ */ new URL('./riv-data.wasm', import.meta.url),
  /* @__PURE__ */ new URL('./riv-nested.wasm', import.meta.url),
  /* @__PURE__ */ new URL('./riv-sound.wasm?no-inline', import.meta.url),
  /* @__PURE__ */ new URL('./riv-watermark.wasm?no-inline', import.meta.url),
]
let core: string
export const address = (url?: string) => (core = url ?? near.href)

/** Adds some of the `parts`. With a `wasmUrl` they are next to that. */
export async function extend(exports: WebAssembly.Exports, which: number) {
  // As in the player's load.ts: one from another build must not fit.
  const build = new TextDecoder().decode(WebAssembly.Module.customSections((await compiled.get(core))!, 'build')[0])
  await Promise.all(parts.filter((_, i) => which & (1 << i)).map(async (part) => {
    const url = core === near.href ? part.href.replace(/\?no-inline$/, '') : new URL(part.pathname.split('/').pop()!, core).href
    await WebAssembly.instantiate(await once(compiled, url, () => compile(url)), { [build]: exports })
  }))
}
