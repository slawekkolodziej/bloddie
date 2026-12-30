/**
 * The load.ts of the worker for files with a state machine: it also knows where acts.ts and the wasm of `blood/rig` are. The page says so behind the
 * URL of the player's wasm, with a `#` before each.
 */
import { compile } from '../../player/src/download.ts'
import type { Animation } from '../../player/src/worker/animation.ts'
import { instantiate as start } from './load.ts'

export { bit, loadFilm, loadActs, acquire, expect, foresee, give, loadFonts, loadImages, loadScore, once, parts, release } from './load-images.ts'

let urls: string[] = []
let rig: Promise<WebAssembly.Instance> | undefined

export const instantiate: typeof start = (wasmUrl) => {
  urls = wasmUrl.split('#')
  return start(wasmUrl)
}

/** Both at once, when the first file with a state machine starts. One instance is enough for all of them. */
export async function loadMachine() {
  const [, script, wasm] = urls as [string, string, string]
  rig ??= compile(wasm).then((module) => WebAssembly.instantiate(module))
  rig.catch(() => (rig = undefined))
  const { run } = (await import(script)) as typeof import('./acts.ts')
  return { run: (animation: Animation) => run(animation, rig!) }
}
