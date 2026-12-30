/** Stands in for the player's load.ts in the workers for compiled animations: the last URL after the wasm is the optional score reader. */
import type { Given } from '../../player/src/protocol.ts'
import { coreAt, give as keep } from '../../player/src/worker/files.ts'
import { instead, type Exports } from './engine.ts'

export { acquire, expect, once, release } from '../../player/src/worker/files.ts'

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
let score: string
export const loadScore = COMPILED_SOUND ? () => import(score) : foresee

export async function instantiate(wasmUrl: string): Promise<Exports> {
  if (COMPILED_SOUND) score = wasmUrl.split('#').at(-1)!
  const module = await coreAt(wasmUrl)
  return (await WebAssembly.instantiate(module)).exports as unknown as Exports
}
