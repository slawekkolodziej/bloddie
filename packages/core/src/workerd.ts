/** `optimize` for Cloudflare Workers, whose tools make modules of these files. */
import jpeg from '../dist/encode/jpeg.wasm'
import png from '../dist/encode/png.wasm'
import unwebp from '../dist/encode/unwebp.wasm'
import webp from '../dist/encode/webp.wasm'
import precompile from '../dist/precompile.wasm'
import { handler, type OptimizerOptions } from './handler.ts'
import { isolate } from './isolate.ts'
import { optimizer } from './optimizer.ts'

export { NotAnimation } from './optimizer.ts'

export const optimize = optimizer(isolate({ precompile, webp, unwebp, png, jpeg }))

// A Worker has no network of its own around it, so names are all there is to check. What one request waits for ends with it, so another cannot have it.
export const createOptimizer = (options: OptimizerOptions) => handler(options, { optimize, fetch: (url, init) => fetch(url, init), shares: false })
