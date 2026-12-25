/**
 * Makes the images in an animation smaller, once and for all that can become of it. Encoding is left to `sharp`, which a
 * project has or has not. Knows nothing about bundlers.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib'
import type Sharp from 'sharp'
import type { Images } from './choice.ts'
import type { Sizes } from './prepare.ts'

/** How much smaller one has to get, to be another file than the original. */
const WORTH = 0.9
/** How much larger one without loss may be than one with. */
const NEARLY = 1.25

/** Encoders that run at the same time. Three take 2.5 GB with the largest images, and all at once 4.5 GB. */
const AT_ONCE = 3

const hashOf = (...parts: (string | Uint8Array)[]) => parts.reduce((hash, part) => hash.update(part), createHash('sha256')).digest('hex').slice(0, 24)

/** That of the project, or the one that Astro has brought. */
async function find(root: string): Promise<typeof Sharp | undefined> {
  const from = createRequire(join(root, 'package.json'))
  const places = [() => from.resolve('sharp'), () => createRequire(import.meta.url).resolve('sharp'), () => createRequire(from.resolve('astro')).resolve('sharp')]
  for (const place of places) {
    try {
      return (await import(pathToFileURL(place()).href)).default
    } catch {
      // The next one, or it lacks the part for this machine.
    }
  }
}

/** Writes a file that another build may read meanwhile. */
export function keep(path: string, data: Uint8Array | string) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(`${path}.${process.pid}`, data)
  renameSync(`${path}.${process.pid}`, path)
}

const isPng = (data: Buffer) => data.length > 32 && data.readUInt32BE(0) === 0x89504e47
const isWebp = (data: Buffer) => data.toString('latin1', 8, 12) === 'WEBP'
const isJpeg = (data: Buffer) => data.length > 32 && data.readUInt16BE(0) === 0xffd8

/** Whether a PNG moves, or says more about its colors than that they are the usual ones, which could get lost. */
function isOdd(data: Buffer) {
  let usual = false
  let gamma = false
  for (let at = 8; at + 12 <= data.length; at += 12 + data.readUInt32BE(at)) {
    const type = data.toString('latin1', at + 4, at + 8)
    if (type === 'IDAT') break
    if (type === 'acTL') return true
    // Primaries and curve of sRGB.
    if (type === 'cICP' && (data[at + 8] !== 1 || data[at + 9] !== 13)) return true
    if (type === 'sRGB') usual = true
    if (type === 'gAMA') gamma = data.readUInt32BE(at + 8) !== 45455
  }
  return gamma && !usual
}

/** Finds the images that `file` only refers to. */
export const loader = (file: string, shrink: (data: Buffer) => Promise<Buffer>) => (path: string) =>
  /^https?:/.test(path) ? undefined : readFile(join(dirname(file), path)).then((data) => shrink(data), () => undefined)

/** Reads and writes images, and remembers in `cache` what became of each. */
export function shrinker(setting: Images, { root, cache }: { root: string; cache: string }, load = find) {
  let sharp: Promise<typeof Sharp | undefined> | undefined
  /** By content, as exporters write the same one many times. Nothing for those that stay. */
  const known = new Map<string, Promise<Buffer | undefined>>()
  /** Bytes of those that nobody could make smaller. */
  let missed = 0

  async function encode(sharp: typeof Sharp, data: Buffer): Promise<Buffer | undefined> {
    const { space, depth, icc, orientation = 1 } = await sharp(data).metadata()
    if (!/^(srgb|b-w)$/.test(space!) || depth !== 'uchar' || orientation !== 1 || (icc && !/s\0?R\0?G\0?B/.test(icc.toString('latin1')))) return
    const exact = await sharp(data).webp({ lossless: true, effort: 4 }).toBuffer()
    if (setting === 'lossless') return exact
    // At the same distance from the original AVIF is a third smaller than WebP, and keeps the edges between colors.
    const close = await sharp(data).avif({ quality: setting as number, effort: 4, chromaSubsampling: '4:4:4' }).toBuffer()
    return exact.length <= close.length * NEARLY ? exact : close
  }

  /** A large image takes hundreds of megabytes while it is encoded, so only some are at a time. */
  const lanes = Array.from({ length: AT_ONCE }, () => Promise.resolve())
  let turn = 0
  function queued<T>(job: () => Promise<T>) {
    const lane = turn++ % AT_ONCE
    const it = lanes[lane]!.then(job)
    lanes[lane] = it.then(() => {}, () => {})
    return it
  }

  async function make(data: Buffer): Promise<Buffer | undefined> {
    const it = await (sharp ??= load(root))
    if (!it) {
      missed += data.length
      return
    }
    const kept = join(cache, `${hashOf(data, `${setting} ${JSON.stringify(it.versions)}`)}.image`)
    let made: Buffer
    try {
      made = readFileSync(kept)
    } catch {
      const smaller = isPng(data) && isOdd(data) ? undefined : await queued(() => encode(it, data)).catch(() => undefined)
      // An empty file stands for the original.
      made = smaller && smaller.length < data.length * WORTH ? smaller : Buffer.alloc(0)
      keep(kept, made)
    }
    return made.length ? made : undefined
  }

  /** An image, or what it is already if there is nothing to gain. */
  async function shrink(data: Buffer, sizes?: Sizes): Promise<Buffer> {
    if (setting === false || !(isPng(data) || isJpeg(data))) return data
    const key = hashOf(data)
    if (!known.has(key)) known.set(key, make(data))
    const made = (await known.get(key)) ?? data
    if (sizes) {
      sizes.before += data.length
      sizes.after += made.length
    }
    return made
  }

  /** Those that a Lottie file has in itself. */
  async function inJson(source: Buffer, sizes: Sizes): Promise<Buffer> {
    // Each byte is a character, so nothing else changes.
    const text = source.toString('latin1')
    const all = [...text.matchAll(/"data:image\\?\/\w+;base64,([\w+/=\\]{100,})"/g)].map(async ({ 0: { length }, 1: code, index }) => {
      const data = Buffer.from(code!.replace(/\\/g, ''), 'base64')
      const made = await shrink(data, sizes)
      return { index, length, made: made === data ? undefined : made }
    })
    const parts: string[] = []
    let at = 0
    for (const { index, length, made } of await Promise.all(all)) {
      if (!made) continue
      parts.push(text.slice(at, index), `"data:image/${isWebp(made) ? 'webp' : 'avif'};base64,${made.toString('base64')}"`)
      at = index + length
    }
    return at ? Buffer.from(parts.join('') + text.slice(at), 'latin1') : source
  }

  /** A Lottie file with smaller images. It stays what it is, JSON or an archive, and the same if there is nothing to gain. */
  async function slim(source: Buffer): Promise<{ source: Buffer; sizes: Sizes }> {
    const sizes = { before: 0, after: 0 }
    if (setting === false) return { source, sizes }
    if (source.readUInt32BE(0) !== 0x504b0304) return { source: await inJson(source, sizes), sizes }
    // The player says what is wrong with an archive.
    const files = entries(source).map(async (file) => {
      const data = unpack(file)
      const made = await (file.name.endsWith('.json') ? inJson(data, sizes) : shrink(data, sizes))
      return made === data ? file : { ...file, ...packed(made) }
    })
    const all = await Promise.all(files)
    return { source: sizes.after < sizes.before ? archive(all) : source, sizes }
  }

  return { shrink, slim, missed: () => missed }
}

interface Entry {
  name: string
  /** The bits, method and time as they are in the archive. */
  flags: number
  method: number
  time: number
  crc: number
  size: number
  body: Buffer
}

/** As in blood/parse/zip.blood: what one archive may have, and unpack to. */
const MAX_ENTRIES = 4096
const MAX_SIZE = 64 << 20

export function entries(b: Buffer): Entry[] {
  const end = b.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'))
  // The directory comes right before the end record, whose word for its place can be wrong.
  let at = end - b.readUInt32LE(end + 12)
  if (b.readUInt32LE(at) !== DIRECTORY) at = b.readUInt32LE(end + 16)
  const all: Entry[] = []
  for (; b.readUInt32LE(at) === DIRECTORY && all.length < MAX_ENTRIES; at += 46 + b.readUInt16LE(at + 28) + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32)) {
    const head = b.readUInt32LE(at + 42)
    const start = head + 30 + b.readUInt16LE(head + 26) + b.readUInt16LE(head + 28)
    all.push({
      name: b.toString('latin1', at + 46, at + 46 + b.readUInt16LE(at + 28)),
      // Without the bit for sizes that come after the data.
      flags: b.readUInt16LE(at + 8) & ~8, method: b.readUInt16LE(at + 10), time: b.readUInt32LE(at + 12), crc: b.readUInt32LE(at + 16), size: b.readUInt32LE(at + 24),
      body: b.subarray(start, start + b.readUInt32LE(at + 20)),
    })
  }
  return all
}
const DIRECTORY = 0x02014b50

export const unpack = ({ method, body }: Entry) => (method === 8 ? inflateRawSync(body, { maxOutputLength: MAX_SIZE }) : body)

/** Images are packed already. */
export function packed(data: Buffer) {
  const body = deflateRawSync(data, { level: 9 })
  const small = body.length < data.length
  return { method: small ? 8 : 0, crc: crc32(data), size: data.length, body: small ? body : data }
}

export function archive(files: Entry[]) {
  const parts: Buffer[] = []
  const directory: Buffer[] = []
  let at = 0
  for (const { name, flags, method, time, crc, size, body } of files) {
    /** What an entry says in both places. */
    const same = Buffer.alloc(26)
    same.writeUInt16LE(20, 0)
    same.writeUInt16LE(flags, 2)
    same.writeUInt16LE(method, 4)
    same.writeUInt32LE(time, 6)
    same.writeUInt32LE(crc, 10)
    same.writeUInt32LE(body.length, 14)
    same.writeUInt32LE(size, 18)
    same.writeUInt16LE(name.length, 22)
    const label = Buffer.from(name, 'latin1')
    const more = Buffer.alloc(14)
    more.writeUInt32LE(at, 10)
    parts.push(Buffer.from('PK\x03\x04', 'latin1'), same, label, body)
    directory.push(Buffer.from('PK\x01\x02\x14\0', 'latin1'), same, more, label)
    at += 30 + label.length + body.length
  }
  const all = Buffer.concat(directory)
  const end = Buffer.alloc(22)
  end.write('PK\x05\x06', 'latin1')
  end.writeUInt16LE(files.length, 8)
  end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(all.length, 12)
  end.writeUInt32LE(at, 16)
  return Buffer.concat([...parts, all, end])
}
