import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { brotliDecompressSync } from 'node:zlib'

/** pack.ts stores the build-only Rive variants together. The plugins still emit each original file. */
let variants: Map<string, Buffer> | undefined
export function asset(path: string) {
  if (!path.endsWith('-core.wasm') || existsSync(path)) return readFileSync(path)
  if (!variants) {
    const data = brotliDecompressSync(readFileSync(join(dirname(path), 'core.br')))
    let at = data.indexOf(10) + 1
    const index: [string, number][] = JSON.parse(data.toString('utf8', 0, at))
    variants = new Map()
    for (const [name, length] of index) {
      variants.set(name, data.subarray(at, at + length))
      at += length
    }
  }
  return variants.get(basename(path)) ?? readFileSync(path)
}
