import { createHash } from "node:crypto"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { basename, dirname, join } from "node:path"
import { features } from "./features.ts"
import { CORPUS } from "./paths.ts"

/** Longest side of a comparison render, in pixels. */
const LONGEST_SIDE = 400
const FRAMES = 5
/** For files whose motion is what's under test, so a wrong in-between is caught. */
const FRAMES_ANIMATED = 9
const MOTION_FEATURES = ["trim", "repeater", "expression", "time-remap", "auto-orient", "text-animator", "morph"]

export interface Size {
  w: number
  h: number
}

/** One size to render a file at. After Effects references have their own, native size. */
export interface Shot {
  size: Size
  /** Composition frames (not offsets from the in point), ascending. */
  frames: number[]
}

export interface CorpusFile {
  /** Path relative to the corpus. */
  path: string
  folder: string
  /** Covers the JSON and the image files it names. */
  hash: string
  inPoint: number
  /** In frames. */
  length: number
  features: string[]
  missingAssets: string[]
  shot: Shot
  ae?: Shot & { images: Record<number, string> }
}

export interface Lottie {
  v?: string
  w: number
  h: number
  ip: number
  op: number
  layers: any[]
  assets?: any[]
  fonts?: { list?: any[] }
  chars?: any[]
}

export function readLottie(path: string): Lottie {
  return JSON.parse(readFileSync(join(CORPUS, path), "utf8").replace(/^\uFEFF/, ""))
}

/** File assets a Lottie names, as paths relative to the corpus. */
export function externalImages(path: string, lottie: Lottie): { name: string; path: string }[] {
  return (lottie.assets ?? [])
    .filter((a) => typeof a.p === "string" && !a.p.startsWith("data:"))
    .map((a) => ({ name: a.p, path: join(dirname(path), a.u ?? "", a.p) }))
}

export function listCorpus(filter?: string): CorpusFile[] {
  const wanted = filter?.toLowerCase()
  return (readdirSync(CORPUS, { recursive: true }) as string[])
    .filter((p) => p.endsWith(".json") && !p.endsWith("-meta.json") && !p.startsWith(".refs"))
    .sort()
    .map(describe)
    .filter((f) => !wanted || f.path.toLowerCase().includes(wanted) || f.features.includes(wanted))
}

function describe(path: string): CorpusFile {
  const lottie = readLottie(path)
  const hash = createHash("sha256").update(readFileSync(join(CORPUS, path)))
  const missingAssets: string[] = []
  for (const image of externalImages(path, lottie)) {
    const file = join(CORPUS, image.path)
    if (existsSync(file)) hash.update(readFileSync(file))
    else missingAssets.push(image.path)
  }
  const found = features(lottie)
  const count = found.some((f) => MOTION_FEATURES.some((m) => f.startsWith(m))) ? FRAMES_ANIMATED : FRAMES
  return {
    path,
    folder: dirname(path),
    hash: hash.digest("hex").slice(0, 16),
    inPoint: lottie.ip,
    length: lottie.op - lottie.ip,
    features: found,
    missingAssets,
    shot: { size: fit(lottie, LONGEST_SIDE), frames: spread(lottie, count) },
    ae: afterEffects(path, lottie),
  }
}

export function fit({ w, h }: Size, side: number): Size {
  const k = side / Math.max(w, h)
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}

/** Whole frames only: players round fractional in points differently, and that isn't under test. */
function spread({ ip, op }: Lottie, count: number): number[] {
  const first = Math.ceil(ip)
  const length = Math.max(1, op - first)
  const frames = Array.from({ length: count }, (_, i) => first + Math.floor((i * length) / count))
  return [...new Set(frames)].filter((f, i) => i === 0 || f < op)
}

function afterEffects(path: string, lottie: Lottie): CorpusFile["ae"] {
  const dir = join(CORPUS, dirname(path))
  const stem = basename(path, ".json")
  const images: Record<number, string> = {}
  for (const name of readdirSync(dir)) {
    const frame = name.startsWith(`${stem}-`) ? /^(\d+)\.png$/.exec(name.slice(stem.length + 1)) : null
    if (frame) images[Number(frame[1])] = join(dirname(path), name)
  }
  const frames = Object.keys(images).map(Number).sort((a, b) => a - b)
  return frames.length ? { size: { w: lottie.w, h: lottie.h }, frames, images } : undefined
}
