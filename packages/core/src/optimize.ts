/** `optimize` for Node: in threads, so that a file can be given up, and that others go on meanwhile. */
import { readFileSync } from 'node:fs'
import { convert } from './apart.ts'
import { compiler } from './compiler.ts'
import { handler, type OptimizerOptions } from './handler.ts'
import { guardedFetch } from './internet.ts'
import { optimizer } from './optimizer.ts'
import { pool } from './pool.ts'

export type { OptimizerOptions, Store } from './handler.ts'
export { NotAnimation, type Format, type Optimize, type Optimized, type OptimizeOptions } from './optimizer.ts'

// Written out, as what packs functions looks for files that way.
const files = {
  webp: new URL('../dist/encode/webp.wasm', import.meta.url),
  unwebp: new URL('../dist/encode/unwebp.wasm', import.meta.url),
  png: new URL('../dist/encode/png.wasm', import.meta.url),
  jpeg: new URL('../dist/encode/jpeg.wasm', import.meta.url),
}
let run: ReturnType<typeof pool> | undefined
const encode: ReturnType<typeof pool> = (...job) =>
  (run ??= pool(new URL('../dist/encode/encoder.js', import.meta.url), { precompile: compiler(), ...Object.fromEntries(Object.entries(files).map(([name, file]) => [name, new WebAssembly.Module(readFileSync(file))])) }))(...job)

export const optimize = optimizer({ convert, encode })

/** Gives a `(Request) => Promise<Response>` that makes animations smaller. */
export const createOptimizer = (options: OptimizerOptions) => handler(options, { optimize, fetch: guardedFetch, shares: true })
