/** Keep the engine's score. Replace the JSON string locations with byte ranges in a separate file. */
import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { audio, isBeside } from './beside.ts'
import type { ConvertOptions, start } from './convert.ts'
import { compress } from './pcm.ts'

const LIMIT = 16_000_000
const MAX_SCORE = 4 * (3 + 64 * 4 + 4096 * 8)

export async function soundtrack(own: ReturnType<typeof start>, source: Uint8Array, load: ConvertOptions['load'], sizes = { before: 0, after: 0 }) {
  const { x, put } = own
  const original = put(source)
  const ask = (data: Uint8Array, name = '', room = MAX_SCORE) => {
    const input = data === source ? original : put(data)
    const title = put(new TextEncoder().encode(name))
    const read = (size: number) => {
      const [ptr] = put(new Uint8Array(size))
      const length = x.bc_sound(...input, ...title, ptr, size >>> 2)
      if (length < 0) throw new Error('the sound or its score cannot be read')
      return { length, ptr }
    }
    let result = read(room)
    if (result.length > room) {
      if (result.length > (name ? LIMIT : 64 << 20)) throw new Error('the sound archive is too large')
      result = read((result.length + 3) & ~3)
    }
    return new Uint8Array(x.memory.buffer, result.ptr, result.length).slice()
  }
  const zip = source[0] === 80
  const json = zip || source[0] === 31 ? ask(source) : source
  const score = ask(json)
  const words = new Uint32Array(score.buffer)
  const used = new Set<number>()
  for (let i = 3 + words[0]! * 4; i < words.length; i += 8) used.add(words[i]!)
  const text = (i: number) => {
    const value = new TextDecoder().decode(json.subarray(words[i]!, words[i]! + words[i + 1]!))
    return value.includes('\\') ? JSON.parse(`"${value}"`) as string : value
  }
  const files: Uint8Array[] = []
  let total = 0
  for (let file = 0; file < words[0]!; file++) {
    const i = 3 + file * 4
    const path = text(i)
    const name = text(i + 2)
    words.fill(0, i, i + 4)
    if (!used.has(file)) continue
    let data: Uint8Array
    if (name.startsWith('data:')) {
      const comma = name.indexOf(',')
      if (!/;base64$/i.test(name.slice(0, comma))) throw new Error('the embedded sound is not base64')
      data = Buffer.from(name.slice(comma + 1), 'base64')
    } else if (zip) data = ask(source, name)
    else if (isBeside(path + name)) {
      const bytes = await load?.(path + name)
      if (!bytes || !audio(bytes)) throw new Error(`cannot read ${path + name} as a sound`)
      data = bytes
    } else {
      if (!/^(\/|https?:\/\/)/i.test(path + name)) throw new Error('the sound needs a web URL')
      words[i + 2] = 1
      data = new TextEncoder().encode(path + name)
    }
    total += data.length
    if (total > LIMIT) throw new Error('the sound files together exceed 16 MB')
    files[file] = data
  }
  return packScore(score, files, () => own, sizes)
}

/** Both compilers use the same score. Keep a single copy of each recording. */
export function packScore(score: Uint8Array<ArrayBuffer>, recordings: Uint8Array[], compiler: () => ReturnType<typeof start>, sizes: { before: number; after: number }) {
  const words = new Uint32Array(score.buffer)
  const files: Uint8Array[] = [score]
  let length = score.length
  const known = new Map<string, number>()
  let total = 0
  for (const [file, recording] of recordings.entries()) {
    if (!recording?.length) continue
    const i = 3 + file * 4
    let data = recording
    total += data.length
    if (total > LIMIT) throw new Error('the sound files together exceed 16 MB')
    if (!words[i + 2]) data = compress(data, compiler, sizes)
    const key = createHash('sha256').update(data).digest('hex')
    if (!known.has(key)) {
      known.set(key, length)
      length += data.length
      files.push(data)
    }
    words[i] = known.get(key)!
    words[i + 1] = data.length
  }
  const out = new Uint8Array(length)
  let at = 0
  for (const file of files) {
    out.set(file, at)
    at += file.length
  }
  // The repeated notes of a long score often compress much more than its MP3s.
  const packed = gzipSync(out, { level: 9 })
  return packed.length < out.length ? packed : out
}
