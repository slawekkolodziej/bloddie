/** Only the worker bundle uses these browser implementations of the synchronous host calls. */
import { sha256 } from '@noble/hashes/sha2'
import { bytesToHex } from '@noble/hashes/utils'
// @ts-expect-error The package has types only for its root entry.
import deflateModule from 'pako/lib/deflate.js'
// @ts-expect-error The package has types only for its root entry.
import inflateModule from 'pako/lib/inflate.js'
// @ts-expect-error The package only declares its public compression API.
import checksum from 'pako/lib/zlib/crc32.js'
// @ts-expect-error Brotli has no type declarations.
import { BrotliDecompress } from 'brotli/dec/decode.js'
// @ts-expect-error Brotli has no type declarations.
import { BrotliInput, BrotliOutput } from 'brotli/dec/streams.js'
import { Buffer } from 'buffer/'
export { Buffer }

const { Inflate } = inflateModule as typeof import('pako')
const { deflateRaw, gzip } = deflateModule as typeof import('pako')

export const basename = (path: string, suffix = '') => {
  const name = path.split('/').pop()!
  return suffix && name.endsWith(suffix) ? name.slice(0, -suffix.length) : name
}
export function createHash() {
  const hash = sha256.create()
  return {
    update(data: Uint8Array | string) { hash.update(data); return this },
    digest() { return bytesToHex(hash.digest()) },
  }
}
export const crc32 = (data: Uint8Array) => checksum(0, data, data.length, 0) >>> 0
export const deflateRawSync = (data: Uint8Array, options: { level: 1 | 9 }) => Buffer.from(deflateRaw(data, options))
export const gzipSync = gzip
type Limit = { maxOutputLength?: number }
function inflate(data: Uint8Array, raw: boolean, { maxOutputLength = 64 << 20 }: Limit = {}) {
  const stream = new Inflate({ raw })
  const chunks: Uint8Array[] = []
  let length = 0
  stream.onData = data => {
    const chunk = data instanceof Uint8Array ? data : new Uint8Array(data)
    if ((length += chunk.length) > maxOutputLength) throw new Error('The unpacked file is too large.')
    chunks.push(chunk)
  }
  if (!stream.push(data) || stream.err || !stream.result) throw new Error('The compressed file is damaged.')
  return Buffer.concat(chunks)
}
export const inflateSync = (data: Uint8Array, limit?: Limit) => inflate(data, false, limit)
export const inflateRawSync = (data: Uint8Array, limit?: Limit) => inflate(data, true, limit)
export function brotliDecompressSync(data: Uint8Array, { maxOutputLength }: Required<Limit>) {
  const output = new BrotliOutput(new Uint8Array(maxOutputLength))
  // The decoder normally grows this buffer at each block boundary.
  Object.defineProperty(output, 'buffer', { writable: false })
  BrotliDecompress(new BrotliInput(data), output)
  return output.buffer.subarray(0, output.pos)
}
