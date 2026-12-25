/** Stands in for the player's load.ts in the workers for compiled animations: there is one wasm file, and nothing else to load. */
import { compile } from '../../player/src/download.ts'
import type { Given } from '../../player/src/protocol.ts'
import { compiled, once, take } from '../../player/src/worker/load.ts'
import { instead, type Exports } from './engine.ts'

export { acquire, expect, give, once, release } from '../../player/src/worker/load.ts'

export const parts = []
/** Nobody calls the last two: text in a compiled file is shapes, and its images are loaded with it. */
export const foresee = () => {}
export const loadFonts = foresee
export const loadImages = foresee
export const loadMachine = () => Promise.reject(instead('This player has no state machines'))

export async function instantiate(wasmUrl: string): Promise<Exports> {
  const module = await once(compiled, wasmUrl, async () => ((await take('')) as Given as WebAssembly.Module | undefined) ?? compile(wasmUrl))
  return (await WebAssembly.instantiate(module)).exports as unknown as Exports
}
