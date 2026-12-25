/** Stands in for the player's load.ts in the workers for compiled animations: there is one wasm file, and nothing else to load. */
import { compile, get } from '../../player/src/download.ts'
import type { Given } from '../../player/src/protocol.ts'
import { compiled, once, take } from '../../player/src/worker/load.ts'
import type { Exports } from './engine.ts'

export { expect, give, once } from '../../player/src/worker/load.ts'

export const parts = []
/** Nobody calls the last two: text in a compiled file is shapes, and load-images.ts has its own. */
export const foresee = () => {}
export const loadFonts = foresee
export const loadImages: () => unknown = foresee

export async function instantiate(wasmUrl: string): Promise<Exports> {
  const module = await once(compiled, wasmUrl, async () => ((await take('')) as Given as WebAssembly.Module | undefined) ?? compile(wasmUrl))
  return (await WebAssembly.instantiate(module)).exports as unknown as Exports
}

const files = new Map<string, Promise<Response>>()
const users = new Map<string, number>()

/** The file at a URL, which may still be on its way, downloaded once for all animations that hold it. Pair with `release`. */
export function acquire(url: string): Promise<Response> {
  users.set(url, (users.get(url) ?? 0) + 1)
  return once(files, url, async () => {
    const given = (await take(url)) as BodyInit | undefined
    return given ? new Response(given) : get(url)
  })
}

export function release(url: string) {
  const left = users.get(url)! - 1
  users.set(url, left)
  if (!left) files.delete(url)
}
