/** What `optimize` needs where there is one thread, and a memory that all requests share: Cloudflare Workers. */
import { codecs } from './codecs.ts'
import { isRiv } from './attributes.ts'
import { convertRiv } from './riv.ts'
import { convertHere } from './convert.ts'
import type { Host } from './optimizer.ts'

/** Megabytes for the compiler. An isolate has 128 for all it does, and is ended when it takes more. */
const MOST = 80
/** Millions of pixels that an image may have: a codec takes 40 MB for each. */
const MOST_PIXELS = 2

export function isolate(wasm: Record<string, WebAssembly.Module>): Omit<Host, 'fetch'> {
  /** Images are written one after the other, and each time all memory for it is new, since that of a codec never shrinks. */
  let last: Promise<unknown> = Promise.resolve()
  return {
    async convert(source, options) {
      const how = { ...options, most: MOST }
      try {
        if (isRiv(source)) return convertRiv(source, how, (await import('../dist/rive-compile.wasm')).default)
        return await convertHere(source, how, wasm.precompile!)
      } catch (error) {
        throw error instanceof WebAssembly.RuntimeError || (error as Error).message === 'out of memory' ? new Error('it needs too much memory') : error
      }
    },
    encode(job, millions) {
      if (millions > MOST_PIXELS) return Promise.reject(new Error('an image is too large'))
      const run = last.then(() => codecs(wasm)(job))
      last = run.catch(() => {})
      return run
    },
  }
}
