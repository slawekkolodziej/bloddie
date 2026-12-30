/** Stands in for the player's load.ts in the workers for compiled animations: there is one wasm file, and nothing else to load. */
import { compile } from '../../player/src/download.ts'
import type { Given } from '../../player/src/protocol.ts'
import { compiled, give as keep, once, take } from '../../player/src/worker/load.ts'
import { instead, type Exports } from './engine.ts'

export { acquire, expect, once, release, bit, loadFilm, loadActs } from '../../player/src/worker/load.ts'

/** The page hands over animations while they still arrive, see download.ts. This player takes them as a whole. */
export const give = (url: string, what: Given | undefined) => keep(url, (url && what ? new Response(what as BodyInit).arrayBuffer() : what) as Given)

export const parts = []
/** Text in a compiled file is shapes. load-images.ts has its own for images. */
export const foresee = () => {}
export const loadFonts = foresee
export const loadImages: () => unknown = foresee
let told = false
/** Says it once, as pages can call for one with each move of the pointer. */
export const loadMachine = () => (told ? new Promise<never>(() => {}) : ((told = true), Promise.reject(instead('This player has no state machines'))))
// Rive shares this loader. Its programs have no Lottie score.
export const loadScore = !ENGINE && COMPILED_SOUND ? () => import('../../player/src/worker/score.ts') : foresee

export async function instantiate(wasmUrl: string): Promise<Exports> {
  const module = await once(compiled, wasmUrl, async () => ((await take('')) as Given as WebAssembly.Module | undefined) ?? compile(wasmUrl))
  return (await WebAssembly.instantiate(module)).exports as unknown as Exports
}
