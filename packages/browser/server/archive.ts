/** Reads `.lottie`, `.zip` and `.tgs` in memory. They are downloads from strangers, so sizes in them may lie. */
import { basename, extname } from 'node:path'
import { gunzipSync, inflateRawSync } from 'node:zlib'

const MOST_JSON = 64 << 20
const MOST_IMAGES = 64 << 20
const MOST_ENTRIES = 4096

export const MIME: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.svg': 'image/svg+xml',
}

interface Entry {
  path: string
  method: number
  packed: number
  size: number
  header: number
}

export interface Unpacked {
  lottie: any
  /** What else the archive has: `themes`, `state-machine`, `several-animations`. */
  extras: string[]
}

const isZip = (b: Buffer) => b.length >= 22 && b.readUInt16BE(0) === 0x504b
const isGzip = (b: Buffer) => b.length >= 18 && b.readUInt16BE(0) === 0x1f8b
const parse = (bytes: Buffer): any => JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''))

/** The animation in a file, with its images inside if it is an archive. Takes the one that the archive starts with. */
export function read(bytes: Buffer): Unpacked {
  if (isGzip(bytes)) return { lottie: parse(gunzipSync(bytes, { maxOutputLength: MOST_JSON })), extras: [] }
  if (!isZip(bytes)) return { lottie: parse(bytes), extras: [] }
  const files = entries(bytes)
  const manifest = files.find(({ path }) => path === 'manifest.json')
  const filed = files.some(({ path }) => isFiled(path))
  const animations = files.filter((it) => it.path.endsWith('.json') && it !== manifest && isFiled(it.path) === filed && !it.path.startsWith('__MACOSX/'))
  const first = manifest && firstOf(bytes, manifest)
  const pick = animations.find(({ path }) => basename(path, '.json') === first) ?? animations[0]
  if (!pick) throw new Error('no animation in the archive')
  const lottie = parse(inflate(bytes, pick, MOST_JSON))
  inlineImages(bytes, files, lottie)
  const extras = [
    files.some(({ path }) => /^(t|themes)\/./.test(path)) && 'themes',
    files.some(({ path }) => /^(s|states)\/./.test(path)) && 'state-machine',
    files.some(({ path }) => /^states\/./.test(path)) && 'state-machine:version-1',
    animations.length > 1 && 'several-animations',
  ].filter((it) => it !== false)
  return { lottie, extras }
}

const isFiled = (path: string) => /^(a|animations)\//.test(path)

function firstOf(bytes: Buffer, manifest: Entry): string | undefined {
  try {
    const it = parse(inflate(bytes, manifest, MOST_JSON))
    return it.initial?.animation ?? it.activeAnimationId ?? it.animations?.[0]?.id
  } catch {
    // The animations are there anyway.
    return
  }
}

function inlineImages(bytes: Buffer, files: Entry[], lottie: any) {
  let room = MOST_IMAGES
  for (const asset of Array.isArray(lottie?.assets) ? lottie.assets : []) {
    if (typeof asset?.p !== 'string' || asset.p.startsWith('data:')) continue
    const file = files.find(({ path }) => basename(path) === basename(asset.p))
    if (!file || file.size > room) continue
    room -= file.size
    const type = MIME[extname(file.path).toLowerCase()] ?? 'application/octet-stream'
    Object.assign(asset, { u: '', e: 1, p: `data:${type};base64,${inflate(bytes, file, file.size).toString('base64')}` })
  }
}

function entries(b: Buffer): Entry[] {
  const end = b.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'), b.length - 22)
  if (end < 0) throw new Error('a damaged archive')
  const found: Entry[] = []
  // The directory is right before the end record, whose word for its place can be wrong.
  let at = end - b.readUInt32LE(end + 12)
  if (at < 0 || b.readUInt32LE(at) !== 0x02014b50) at = b.readUInt32LE(end + 16)
  while (at + 46 <= b.length && b.readUInt32LE(at) === 0x02014b50) {
    if (found.length === MOST_ENTRIES) throw new Error('too many files in the archive')
    const length = b.readUInt16LE(at + 28)
    found.push({
      path: b.toString('utf8', at + 46, at + 46 + length),
      method: b.readUInt16LE(at + 10), packed: b.readUInt32LE(at + 20), size: b.readUInt32LE(at + 24), header: b.readUInt32LE(at + 42),
    })
    at += 46 + length + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32)
  }
  return found
}

function inflate(b: Buffer, { path, method, packed, size, header }: Entry, limit: number): Buffer {
  if (size > limit) throw new Error(`${path} unpacks to ${size} bytes`)
  const start = header + 30 + b.readUInt16LE(header + 26) + b.readUInt16LE(header + 28)
  const data = b.subarray(start, start + packed)
  if (method === 0) return data
  if (method !== 8) throw new Error(`${path} is packed with method ${method}`)
  return inflateRawSync(data, { maxOutputLength: Math.max(1, limit) })
}
