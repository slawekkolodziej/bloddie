import { basename, extname } from "node:path"
import { gunzipSync, inflateRawSync } from "node:zlib"

/** The engine's own limits (blood/parse/zip.blood). Corpus files are untrusted downloads. */
const MAX_JSON = 64 << 20
const MAX_ASSETS = 64 << 20
const MAX_ENTRIES = 4096

const MIME: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml" }

interface Entry {
  path: string
  method: number
  packed: number
  size: number
  header: number
}

export const isPacked = (bytes: Buffer): boolean => isZip(bytes) || isGzip(bytes)
const isZip = (b: Buffer) => b.length >= 22 && b.readUInt16BE(0) === 0x504b
const isGzip = (b: Buffer) => b.length >= 18 && b.readUInt16BE(0) === 0x1f8b

/**
 * The Lottie in a `.lottie`, `.zip` or `.tgs`, with its images inlined, because the oracles only read
 * JSON. Picks the animation the engine picks: the manifest's initial one, else the first.
 */
export function unpack(bytes: Buffer): any {
  if (isGzip(bytes)) return parseJson(gunzipSync(bytes, { maxOutputLength: MAX_JSON }))
  const files = entries(bytes)
  const manifest = files.find((f) => f.path === "manifest.json")
  const filed = files.some((f) => inFolder(f.path))
  const animations = files.filter((f) => f.path.endsWith(".json") && f !== manifest && inFolder(f.path) === filed && !f.path.startsWith("__MACOSX/"))
  const initial = manifest && initialId(bytes, manifest)
  const pick = animations.find((f) => basename(f.path, ".json") === initial) ?? animations[0]
  if (!pick) throw new Error("no animation in the archive")
  const lottie = parseJson(inflate(bytes, pick, MAX_JSON))
  inlineImages(bytes, files, lottie)
  return lottie
}

const inFolder = (path: string) => /^(a|animations)\//.test(path)
export const parseJson = (bytes: Buffer): any => JSON.parse(bytes.toString("utf8").replace(/^\uFEFF/, ""))

function initialId(bytes: Buffer, manifest: Entry): string | undefined {
  try {
    const m = parseJson(inflate(bytes, manifest, MAX_JSON))
    return m.initial?.animation ?? m.activeAnimationId ?? m.animations?.[0]?.id
  } catch {
    // The animations are still there.
    return undefined
  }
}

function inlineImages(bytes: Buffer, files: Entry[], lottie: any): void {
  let room = MAX_ASSETS
  for (const asset of Array.isArray(lottie.assets) ? lottie.assets : []) {
    if (typeof asset?.p !== "string" || asset.p.startsWith("data:")) continue
    const file = files.find((f) => basename(f.path) === basename(asset.p))
    if (!file || file.size > room) continue
    room -= file.size
    const type = MIME[extname(file.path).toLowerCase()] ?? "application/octet-stream"
    Object.assign(asset, { u: "", e: 1, p: `data:${type};base64,${inflate(bytes, file, file.size).toString("base64")}` })
  }
}

/** Reads the central directory. Node has no zip reader, and nothing here may touch the disk. */
function entries(b: Buffer): Entry[] {
  const end = b.lastIndexOf(Buffer.from("PK\x05\x06", "latin1"), b.length - 22)
  if (end < 0) throw new Error("a damaged archive")
  const found: Entry[] = []
  // The directory comes right before the end record, whose word for its place can be wrong.
  let at = end - b.readUInt32LE(end + 12)
  if (at < 0 || b.readUInt32LE(at) !== 0x02014b50) at = b.readUInt32LE(end + 16)
  while (at + 46 <= b.length && b.readUInt32LE(at) === 0x02014b50) {
    if (found.length === MAX_ENTRIES) throw new Error("too many files in the archive")
    const nameLength = b.readUInt16LE(at + 28)
    found.push({
      path: b.toString("utf8", at + 46, at + 46 + nameLength),
      method: b.readUInt16LE(at + 10), packed: b.readUInt32LE(at + 20), size: b.readUInt32LE(at + 24), header: b.readUInt32LE(at + 42),
    })
    at += 46 + nameLength + b.readUInt16LE(at + 30) + b.readUInt16LE(at + 32)
  }
  return found
}

function inflate(b: Buffer, { path, method, packed, size, header }: Entry, limit: number): Buffer {
  if (size > limit) throw new Error(`${path} unpacks to ${size} bytes`)
  const start = header + 30 + b.readUInt16LE(header + 26) + b.readUInt16LE(header + 28)
  const data = b.subarray(start, start + packed)
  if (method === 0) return data
  if (method !== 8) throw new Error(`${path} is packed with method ${method}`)
  // The size in the directory may lie, so the limit goes to zlib as well.
  return inflateRawSync(data, { maxOutputLength: Math.max(1, limit) })
}
