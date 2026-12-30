import type { start } from './convert.ts'
import type { Sizes } from './prepare.ts'

/** Skip the wasm copy for other containers. Blood checks the format and the size saving. */
export function compress(data: Uint8Array, compiler: () => ReturnType<typeof start>, sizes: Sizes) {
  if (data.length < 44 || data.length > 16e6) return data
  const head = String.fromCharCode(...data.subarray(0, 4))
  if (head !== 'RIFF' && head !== 'FORM') return data
  const { put, x } = compiler()
  const input = put(data)
  const out = x.blood_alloc(data.length, 16) >>> 0
  if (!out) return data
  const length = x.bc_flac(...input, out, data.length)
  if (!length) return data
  sizes.before += data.length
  sizes.after += length
  return new Uint8Array(x.memory.buffer, out, length).slice()
}
