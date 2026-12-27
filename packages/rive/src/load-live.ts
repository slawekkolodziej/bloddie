/** For `bloddie/riv`: its wasm is next to it. */
import type { Exports } from '../../tiny/src/engine.ts'
import { compile } from '../../player/src/download.ts'
import { compiled, once } from '../../player/src/worker/load.ts'
import { instantiate as from } from './load.ts'

import * as images from '../../tiny/src/images.ts'

export * from './load.ts'
export const loadImages = async () => images
const near = /* @__PURE__ */ new URL('./riv.wasm', import.meta.url)
/** For files with texts (1), layouts (2), data (4) and artboards inside of others (8). Bundlers have to find each name written out. */
const parts = [
  /* @__PURE__ */ new URL('./riv-text.wasm', import.meta.url),
  /* @__PURE__ */ new URL('./riv-layouts.wasm', import.meta.url),
  /* @__PURE__ */ new URL('./riv-data.wasm', import.meta.url),
  /* @__PURE__ */ new URL('./riv-nested.wasm', import.meta.url),
]
let core: string
export const instantiate = (wasmUrl: string | undefined) => from((core = wasmUrl ?? near.href))

/** Adds some of the `parts`. With a `wasmUrl` they are next to that. */
export async function extend(exports: Exports, which: number) {
  // As in the player's load.ts: one from another build must not fit.
  const build = new TextDecoder().decode(WebAssembly.Module.customSections((await compiled.get(core))!, 'build')[0])
  await Promise.all(parts.filter((_, i) => which & (1 << i)).map(async (part) => {
    const url = core === near.href ? part.href : new URL(part.pathname.split('/').pop()!, core).href
    await WebAssembly.instantiate(await once(compiled, url, () => compile(url)), { [build]: exports as unknown as WebAssembly.ModuleImports })
  }))
}
