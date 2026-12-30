/** Run codecs one at a time. Cloudflare shares its memory across requests.
 * A dedicated browser worker has the same compiler and image limits as Node. */
import { codecs } from './codecs.ts'
import { isRiv } from './attributes.ts'
import { convertRiv } from './riv.ts'
import { convertHere } from './convert.ts'
import type { Host } from './optimizer.ts'

/** Megabytes for the compiler. An isolate has 128 for all it does, and is ended when it takes more. */
const MOST = 80
/** Millions of pixels that an image may have: a codec takes 40 MB for each. */
const MOST_PIXELS = 2

export function isolate(wasm: Record<string, WebAssembly.Module>, load: (name: string) => Promise<WebAssembly.Module> = async name => wasm[name]!, shared = true): Omit<Host, 'fetch'> {
  /** Images are written one after the other, and each time all memory for it is new, since that of a codec never shrinks. */
  let last: Promise<unknown> = Promise.resolve()
  return {
    compiler: () => load('precompile'),
    async convert(source, options) {
      const how = shared ? { ...options, most: MOST } : options
      try {
        if (isRiv(source)) return convertRiv(source, how, await load('rive'), options.sound && options.film ? await load('precompile') : undefined)
        return await convertHere(source, how, await load('precompile'))
      } catch (error) {
        throw error instanceof WebAssembly.RuntimeError || (error as Error).message === 'out of memory' ? new Error('it needs too much memory') : error
      }
    },
    encode(job, millions) {
      if (shared && millions > MOST_PIXELS) return Promise.reject(new Error('an image is too large'))
      const run = last.then(async () => {
        const decoder = job.data[0] === 0x52 ? 'unwebp' : job.data[0] === 0x89 ? 'png' : 'jpeg'
        await Promise.all([decoder, 'webp', ...(job.steps ? ['precompile'] : [])].map(async name => { wasm[name] ??= await load(name) }))
        return codecs(wasm)(job)
      })
      last = run.catch(() => {})
      return run
    },
  }
}
