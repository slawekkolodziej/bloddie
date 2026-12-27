/** Makes the images in an animation smaller, once and for all that can become of it. Knows nothing about bundlers. */
import { createHash } from 'node:crypto'
import { crc32, deflateRawSync, inflateRawSync, inflateSync } from 'node:zlib'
import { isRiv } from './attributes.ts'
import type { Images } from './choice.ts'
import type { Job } from './codecs.ts'
import type { Step } from './convert.ts'
import type { Sizes } from './prepare.ts'

/** How much smaller one has to get, to be another file than the original. */
const WORTH = 0.9
/** How much larger one without loss may be than one with. */
const NEARLY = 1.25

/** Bytes of a PNG for a million pixels, up to which it has flat colors rather than photos. */
const FLAT = 30_000
/** If AVIF takes less of a PNG than this, WebP without loss would take far more. */
const PHOTO = 0.24
/** If that takes fewer bytes than this for a million pixels, AVIF would hardly take less. */
const TINY = 12_500
/** Millions of pixels: more than this have colors at half the size, and more than that stay as they are, for the memory it takes. */
const LARGE = 10
const MOST = 24

/** How wide those in the picture of a first frame are, if they are as wide as that, and at most twice that. Its own longer side is `still.SIDE`. */
const ROUGH = 320
const SIDE = 4000
/** An image in such a picture: its data, its width, and the start of the matrix that places it. */
const IMAGE = /<image href="(data:[^"]*)" width="([^"]*)"[^>]*matrix\((-?[\d.]+) ?(-?[\d.]+)/g

const hashOf = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')

/** What it takes besides the rules here: disk.ts has it for builds. */
export interface Tools {
  /** Runs a codec. */
  encode(job: Job, millions: number): Promise<Uint8Array>
  /** What `make` gives, or did the last time for the same `about`. Nothing is kept of nothing. */
  kept(about: (string | Uint8Array)[], make: () => Promise<Uint8Array | undefined>): Promise<Uint8Array | undefined>
  /** What images that may lose something become. Not every player of Lottie files knows AVIF. */
  lossy: 'avif' | 'lossy-webp'
}

const isPng = (data: Buffer) => data.length > 32 && data.readUInt32BE(0) === 0x89504e47
const isWebp = (data: Buffer) => data.toString('latin1', 8, 12) === 'WEBP'
const uriOf = (made: Buffer) => `data:image/${isWebp(made) ? 'webp' : 'avif'};base64,${made.toString('base64')}`
const isJpeg = (data: Buffer) => data.length > 32 && data.readUInt16BE(0) === 0xffd8

/** Whether a color profile is the usual one. */
const isUsual = (profile: Buffer) => /s\0?R\0?G\0?B/.test(profile.toString('latin1'))

/** Millions of pixels, or nothing if it moves, has more than 8 bits, or colors other than the usual ones, which could get lost. */
function millionsOf(data: Buffer): number | undefined {
  return isPng(data) ? ofPng(data) : isWebp(data) ? ofWebp(data) : ofJpeg(data)
}

/** By its first chunk: with more to it, without loss, or with. */
function ofWebp(data: Buffer) {
  const kind = data[15]
  if (kind === 0x58) return data[20]! & 2 ? undefined : ((data.readUIntLE(24, 3) + 1) * (data.readUIntLE(27, 3) + 1)) / 1e6
  const size = data.readUInt32LE(kind === 0x4c ? 21 : 26)
  return ((size & 0x3fff) * ((size >> (kind === 0x4c ? 14 : 16)) & 0x3fff)) / 1e6
}

function ofPng(data: Buffer) {
  if (data[24]! > 8) return
  let usual = false
  let gamma = false
  for (let at = 8; at + 12 <= data.length; at += 12 + data.readUInt32BE(at)) {
    const type = data.toString('latin1', at + 4, at + 8)
    if (type === 'IDAT') break
    if (type === 'acTL') return
    // Primaries and curve of sRGB.
    if (type === 'cICP' && (data[at + 8] !== 1 || data[at + 9] !== 13)) return
    // Its name, a zero, and a byte that says how it is packed.
    if (type === 'iCCP' && !isUsual(inflateSync(data.subarray(data.indexOf(0, at + 8) + 2, at + 8 + data.readUInt32BE(at))))) return
    if (type === 'sRGB') usual = true
    if (type === 'gAMA') gamma = data.readUInt32BE(at + 8) !== 45455
  }
  if (!gamma || usual) return (data.readUInt32BE(16) * data.readUInt32BE(20)) / 1e6
}

function ofJpeg(data: Buffer) {
  const profile: Buffer[] = []
  for (let at = 2; at + 10 <= data.length && data[at] === 0xff; at += 2 + data.readUInt16BE(at + 2)) {
    const type = data[at + 1]!
    const body = data.subarray(at + 4, at + 2 + data.readUInt16BE(at + 2))
    const name = body.toString('latin1', 0, 11)
    if (name === 'ICC_PROFILE') profile.push(body)
    if (name.startsWith('Exif') && isTurned(body.subarray(6))) return
    // The frame. Those three among them are tables.
    if (type >= 0xc0 && type <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(type)) {
      const [bits, components] = [body[0], body[5]!]
      if (bits !== 8 || components > 3 || (profile.length && !isUsual(Buffer.concat(profile)))) return
      return (body.readUInt16BE(1) * body.readUInt16BE(3)) / 1e6
    }
  }
}

/** Whether EXIF data says that it is to be shown another way up. */
function isTurned(tiff: Buffer) {
  const little = tiff[0] === 0x49
  const short = (at: number) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at))
  const first = little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4)
  for (let i = 0; i < short(first); i++) if (short(first + 2 + i * 12) === 0x0112) return short(first + 10 + i * 12) !== 1
  return false
}

export function shrinker(usual: Images, { encode: run, kept, lossy }: Tools) {
  /** By content, as exporters write the same one many times. Nothing for those that stay. */
  const known = new Map<string, Promise<Buffer | undefined>>()
  /** Where those that got smaller come from, by the hash of what they are now. */
  const origins = new Map<string, Buffer>()

  async function encode(data: Buffer, steps?: Step[], setting = usual): Promise<Uint8Array | undefined> {
    const millions = millionsOf(data)
    if (!millions || millions > MOST) return
    const write = (to: Job['to']) => run({ data, to, quality: setting === 'lossless' ? 100 : (setting as number), half: to === 'avif' && millions > LARGE, ...(steps && { steps }) }, millions)
    if (setting === 'lossless') return isPng(data) || steps ? write('webp') : undefined
    if (!isPng(data)) return write(lossy)
    // What is likely to win goes first, as it can spare the other one. Some PNGs are not packed at all.
    const size = deflateRawSync(data, { level: 1 }).length
    let close = size > millions * FLAT ? await write(lossy) : undefined
    if (close && close.length < size * PHOTO) return close
    const exact = await write('webp')
    if (exact.length < millions * TINY) return exact
    close ??= await write(lossy)
    return exact.length <= close.length * NEARLY ? exact : close
  }

  async function make(data: Buffer): Promise<Buffer | undefined> {
    // An empty file stands for the original. One that fails stays as it is, and the next build tries again: there may only have been too little memory.
    const made = await kept([data, `${usual}`], async () => {
      const smaller = await encode(data)
      return smaller && smaller.length < data.length * WORTH ? smaller : new Uint8Array()
    }).catch(() => undefined)
    if (!made?.length) return
    origins.set(hashOf(made), data)
    return Buffer.from(made)
  }

  /** An image after effects on its colors, or nothing if it is something else than a usual PNG or JPEG. */
  async function paint(image: Uint8Array, steps: Step[]): Promise<Uint8Array | undefined> {
    const data = origins.get(hashOf(image)) ?? Buffer.from(image)
    if (!(isPng(data) || isJpeg(data))) return
    return kept([data, `${usual} ${JSON.stringify(steps)}`], () => encode(data, steps, usual === false ? 'lossless' : usual))
  }

  /** An image, or what it is already if there is nothing to gain. */
  async function shrink(data: Buffer, sizes?: Sizes): Promise<Buffer> {
    if (usual === false || !(isPng(data) || isJpeg(data))) return data
    const key = hashOf(data)
    if (!known.has(key)) known.set(key, make(data))
    const made = (await known.get(key)) ?? data
    if (sizes) {
      sizes.before += data.length
      sizes.after += made.length
    }
    return made
  }

  /**
   * The picture of a first frame, of blood/still, with images of a few KB: it is only there until something plays. Shapes
   * and text stay sharp. Not for whoever wants images as they are.
   */
  async function rough(svg: string): Promise<string> {
    if (typeof usual !== 'number') return svg
    const widths = new Map<string, number>()
    for (const [, uri, width, a, b] of svg.matchAll(IMAGE)) widths.set(uri!, Math.max(widths.get(uri!) ?? 1, Math.min(Math.ceil((Number(width) * Math.hypot(Number(a), Number(b)) * ROUGH) / SIDE), ROUGH * 2)))
    const made = new Map(await Promise.all([...widths].map(async ([uri, width]) => {
      const image = Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64')
      const data = await sketch(origins.get(hashOf(image)) ?? image, width).catch(() => undefined)
      return [uri, data && data.length < image.length ? uriOf(data) : uri] as const
    })))
    return svg.replace(/data:image[^"]*/g, (uri) => made.get(uri) ?? uri)
  }

  async function sketch(data: Buffer, width: number): Promise<Buffer | undefined> {
    const made = await kept([data, `rough ${width}`], async () => {
      const millions = millionsOf(data)
      return !millions || millions > MOST ? undefined : run({ data, to: 'avif', quality: 0, half: false, width }, millions)
    })
    return made && Buffer.from(made)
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
      parts.push(text.slice(at, index), `"${uriOf(made)}"`)
      at = index + length
    }
    return at ? Buffer.from(parts.join('') + text.slice(at), 'latin1') : source
  }

  /** Those in a .riv file: what comes in it after the number of its property for bytes and their length, and begins as an image does. Their size says how large they are drawn, so it stays. */
  async function inRiv(source: Buffer, sizes: Sizes): Promise<Buffer> {
    const parts: Buffer[] = []
    let at = 0
    for (let next = 0; (next = source.indexOf(BYTES, next)) >= 0; ) {
      const [length, start] = wholeAt(source, (next += BYTES.length))
      const data = source.subarray(start, start + length)
      if (data.length < length || !(isPng(data) || isJpeg(data))) continue
      const made = (millionsOf(data) ?? 0) > LARGE ? data : await shrink(data, sizes)
      if (made !== data) parts.push(source.subarray(at, next), whole(made.length), made)
      next = start + length
      if (made !== data) at = next
    }
    return at ? Buffer.concat([...parts, source.subarray(at)]) : source
  }

  /** A Lottie or .riv file with smaller images. It stays what it is, JSON or an archive, and the same if there is nothing to gain. */
  async function slim(source: Buffer): Promise<{ source: Buffer; sizes: Sizes }> {
    const sizes = { before: 0, after: 0 }
    if (usual === false) return { source, sizes }
    if (isRiv(source)) return { source: await inRiv(source, sizes), sizes }
    if (source.readUInt32BE(0) !== 0x504b0304) return { source: await inJson(source, sizes), sizes }
    // The player says what is wrong with an archive.
    let left = MAX_SIZE
    const files = entries(source).map(async (file) => {
      const data = unpack(file, left)
      left -= data.length
      const made = await (file.name.endsWith('.json') ? inJson(data, sizes) : shrink(data, sizes))
      return made === data ? file : { ...file, ...packed(made) }
    })
    const all = await Promise.all(files)
    return { source: sizes.after < sizes.before ? archive(all) : source, sizes }
  }

  return { shrink, slim, paint, rough }
}

/** The number of the property of .riv files that holds the bytes of an image, 212, as they write whole numbers: seven bits in each byte, the lowest first. */
const BYTES = Buffer.from([0xd4, 0x01])
function wholeAt(data: Buffer, at: number): [value: number, next: number] {
  let value = 0
  for (let i = 0; i < 5; i++) {
    const byte = data[at++] ?? 0
    value += (byte & 127) * 128 ** i
    if (byte < 128) break
  }
  return [value, at]
}
function whole(value: number) {
  const all: number[] = []
  for (; value > 127; value = Math.floor(value / 128)) all.push((value % 128) | 128)
  return Buffer.from([...all, value])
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

/** Fails if it is more than `most` bytes. */
export const unpack = ({ method, body }: Entry, most = MAX_SIZE) => (method === 8 ? inflateRawSync(body, { maxOutputLength: Math.max(most, 1) }) : body)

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
