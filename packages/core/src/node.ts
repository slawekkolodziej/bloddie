/** What `optimize` needs, in Node: threads, so that a file can be given up, and that others go on meanwhile. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { convert } from './apart.ts'
import { compiler, here } from './compiler.ts'
import { guardedFetch } from './internet.ts'
import type { Host } from './optimizer.ts'
import { pool } from './pool.ts'

// Written out, as what packs functions looks for files that way.
const files = {
  webp: join(here, '../dist/encode/webp.wasm'),
  unwebp: join(here, '../dist/encode/unwebp.wasm'),
  png: join(here, '../dist/encode/png.wasm'),
  jpeg: join(here, '../dist/encode/jpeg.wasm'),
}
let run: ReturnType<typeof pool> | undefined
const encode: ReturnType<typeof pool> = (...job) =>
  (run ??= pool((options) => new Worker(new URL('../dist/encode/encoder.js', import.meta.url), options), { precompile: compiler(), ...Object.fromEntries(Object.entries(files).map(([name, file]) => [name, new WebAssembly.Module(readFileSync(file))])) }))(...job)

export const node: Host = { convert, encode, fetch: guardedFetch }
