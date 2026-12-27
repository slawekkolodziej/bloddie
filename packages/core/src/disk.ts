/** What only builds need of the disk: where images are, threads that write them, and what became of them the last time. */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Worker } from 'node:worker_threads'
import { brotliDecompressSync } from 'node:zlib'
export { convert } from './apart.ts'
import type { Images } from './choice.ts'
import { compiler } from './compiler.ts'
import { shrinker as shrinkerWith } from './images.ts'
import { pool } from './pool.ts'

// Only the npm package compresses the build-only AVIF module. Hash the
// bytes on disk; decompress once when a build actually needs the module.
declare const BLODDIE_PACKED: boolean
const packed = typeof BLODDIE_PACKED !== 'undefined' && BLODDIE_PACKED
const binary = (name: string) => `${name}.wasm${packed && name === 'avif' ? '.br' : ''}`
const moduleOf = (name: string, data: Buffer) => new WebAssembly.Module(binary(name).endsWith('.br') ? brotliDecompressSync(data) : data)

const encoders = new URL('../dist/encode/', import.meta.url)

const hashOf = (...parts: (string | Uint8Array)[]) => parts.reduce((hash, part) => hash.update(part), createHash('sha256')).digest('hex').slice(0, 24)

/** Writes a file that another build may read meanwhile. */
export function keep(path: string, data: Uint8Array | string) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(`${path}.${process.pid}`, data)
  renameSync(`${path}.${process.pid}`, path)
}

/** Finds the images that `file` only refers to. */
export const loader = (file: string, shrink: (data: Buffer) => Promise<Buffer>) => (path: string) =>
  /^https?:/.test(path) ? undefined : readFile(join(dirname(file), path)).then((data) => shrink(data), () => undefined)

/** One for all: what a build may take is for all of its plugins together. */
let run: ReturnType<typeof pool> | undefined
const CODECS = ['avif', 'webp', 'unwebp', 'png', 'jpeg']
export const encode: ReturnType<typeof pool> = (...job) => (run ??= pool((options) => new Worker(new URL('encoder.js', encoders), options), { precompile: compiler(), ...Object.fromEntries(CODECS.map((name) => [name, moduleOf(name, readFileSync(new URL(binary(name), encoders)))])) }))(...job)
let version: string | undefined

/** Another version of the codecs, or of these rules, makes other files. */
const versionOf = () => hashOf(readFileSync(fileURLToPath(import.meta.url)), ...['encoder.js', '../precompile.wasm', ...CODECS.map(binary)].map((name) => readFileSync(new URL(name, encoders))))

/** Reads and writes images, and remembers in `cache` what became of each. */
export const shrinker = (usual: Images, { cache }: { cache: string }) =>
  shrinkerWith(usual, {
    encode,
    lossy: 'avif',
    async kept([data, ...about], make) {
      const path = join(cache, `${hashOf(data!, `${about.join(' ')} ${(version ??= versionOf())}`)}.image`)
      try {
        return readFileSync(path)
      } catch {
        const made = await make()
        if (made) keep(path, made)
        return made
      }
    },
  })
