/** For `bloddie/riv`: its wasm is next to it. */
import type { Exports } from '../../tiny/src/engine.ts'
import { compile } from '../../player/src/download.ts'
import { compiled, once } from '../../player/src/worker/load.ts'
import { instantiate as from } from './load.ts'

import * as images from '../../tiny/src/images.ts'

export * from './load.ts'
export const loadImages = async () => images
const near = /* @__PURE__ */ new URL('./riv.wasm', import.meta.url)
const texts = /* @__PURE__ */ new URL('./riv-text.wasm', import.meta.url)
let core: string
export const instantiate = (wasmUrl: string | undefined) => from((core = wasmUrl ?? near.href))

/** Adds what files with texts need. With a `wasmUrl` it is next to that. */
export async function extend(exports: Exports) {
  const url = core === near.href ? texts.href : new URL('./riv-text.wasm', core).href
  const module = await once(compiled, url, () => compile(url))
  // As in the player's load.ts: one from another build must not fit.
  const build = new TextDecoder().decode(WebAssembly.Module.customSections((await compiled.get(core))!, 'build')[0])
  await WebAssembly.instantiate(module, { [build]: exports as unknown as WebAssembly.ModuleImports })
}
