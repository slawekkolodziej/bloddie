import { createHash } from "node:crypto"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { basename, dirname, join, sep } from "node:path"
import { features } from "./features.ts"
import { CORPUS, fileOf, isFile, MADE, ROOT } from "./paths.ts"
import { isPacked, parseJson, unpack } from "./unpack.ts"

/** Longest side of a comparison render, in pixels. */
const LONGEST_SIDE = 400
const FRAMES = 5
/** Files per category in the everyday subset; about 200 in all. Sites come first because they are what the player is for. */
const QUICK: Record<string, number> = { website: 40, suite: 20 }
const QUICK_OTHERS = 10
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
  /** Has the same animation without expressions: what the oracles draw if they cannot run those. */
  expected?: string
  /** `real/<category>` for listed files, which can sit deeper than that. */
  folder: string
  /** Covers the JSON and the image files it names. */
  hash: string
  inPoint: number
  /** Frames per second. */
  rate: number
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
  fr?: number
  ip: number
  op: number
  layers: any[]
  mb?: { sa?: number }
  assets?: any[]
  fonts?: { list?: any[] }
  chars?: any[]
}

/** Unpacks archives, so whoever asks sees plain Lottie with the images inside. */
export function readLottie(path: string): Lottie {
  const bytes = readFileSync(fileOf(path))
  const lottie = isPacked(bytes) ? unpack(bytes) : parseJson(bytes)
  for (const key of ["w", "h", "ip", "op"]) if (!Number.isFinite(lottie[key])) throw new Error(`no usable "${key}"`)
  if (!Array.isArray(lottie.layers)) throw new Error("no layers")
  return lottie
}

export interface ExternalImage {
  name: string
  /** Relative to the corpus. */
  path: string
  /** Absolute. Missing if there is no such file, or if the path leads out of the corpus. */
  file?: string
}

export function externalImages(path: string, lottie: Lottie): ExternalImage[] {
  return (lottie.assets ?? [])
    .filter((a) => typeof a?.p === "string" && !a.p.startsWith("data:"))
    .map((a) => ({ name: a.p, ...findImage(path, `${a.u ?? ""}${a.p}`) }))
}

/** `source` comes from an untrusted file. */
export function findImage(path: string, source: string): { path: string; file?: string } {
  const relative = join(dirname(path), source)
  const file = join(CORPUS, relative)
  return { path: relative, file: file.startsWith(CORPUS + sep) && isFile(file) ? file : undefined }
}

/** A row of scripts/corpus.tsv: a file found in use, or from another player's tests. */
interface Row {
  path: string
  sha256: string
  kind: string
  category: string
  pick: string
  holdout: string
  /** When it came to the list: 1 for the first files. */
  batch: string
}

export interface Selection {
  /** Part of a path, or a feature tag. */
  filter?: string
  /** `usual` is the older folders plus the quick subset. */
  scope: "usual" | "quick" | "all" | "holdout"
  kind?: string
  category?: string
  pick?: string
  batch?: string
}

export interface Corpus {
  files: CorpusFile[]
  /** `path: reason` of files that aren't readable Lotties. */
  unreadable: string[]
  /** Listed files that weren't downloaded. */
  absent: number
}

export function listCorpus(selection: Selection = { scope: "usual" }): Corpus {
  const { filter, scope } = selection
  const wanted = filter?.toLowerCase()
  const rows = selectRows(readRows(), selection)
  const present = rows.filter((r) => existsSync(join(CORPUS, r.path)))
  const older = (scope === "usual" || scope === "all") && !narrowed(selection) ? olderFiles() : []
  const corpus: Corpus = { files: [], unreadable: [], absent: rows.length - present.length }
  for (const { path, folder } of [...older.map((path) => ({ path, folder: dirname(path) })), ...present.map((r) => ({ path: r.path, folder: folderOf(r) }))]) {
    try {
      const file = describe(path, folder)
      if (!wanted || path.toLowerCase().includes(wanted) || file.features.includes(wanted)) corpus.files.push(file)
    } catch (e) {
      if (!wanted || path.toLowerCase().includes(wanted)) corpus.unreadable.push(`${path}: ${(e as Error).message.slice(0, 80)}`)
    }
  }
  return corpus
}

const folderOf = (r: Row) => (r.kind === "suite" ? "suites" : `real/${r.category}`)
const narrowed = ({ kind, category, pick, batch }: Selection) => Boolean(kind || category || pick || batch)

function readRows(): Row[] {
  const [head, ...lines] = readFileSync(join(ROOT, "scripts/corpus.tsv"), "utf8").trimEnd().split("\n")
  const names = head.split("\t")
  return lines
    .map((line) => Object.fromEntries(line.split("\t").map((cell, i) => [names[i], cell])) as unknown as Row)
    .filter((r) => r.kind !== "image")
}

function selectRows(rows: Row[], { scope, kind, category, pick, batch, filter }: Selection): Row[] {
  const open = rows.filter((r) => Boolean(r.holdout) === (scope === "holdout"))
  // Asking for a kind, a category or a path in there means all of it, not what the subset has of it.
  const subset = scope === "quick" || (scope === "usual" && !narrowed({ scope, kind, category, pick, batch }) && !/^(real|suites)\//.test(filter ?? ""))
  return (subset ? quickRows(open) : open)
    .filter((r) => (!kind || r.kind === kind) && (!category || r.category === category) && (!pick || r.pick === pick) && (!batch || r.batch === batch))
    .sort((a, b) => (a.path < b.path ? -1 : 1))
}

/**
 * Lowest hashes first: arbitrary, but the same everywhere, and a row more or less changes at most one file.
 * Only from the first batch, so the everyday runs and their baseline stay what they were when the list grows.
 */
function quickRows(rows: Row[]): Row[] {
  const taken: Record<string, number> = {}
  return rows
    .filter((r) => r.batch === "1")
    .toSorted((a, b) => (a.sha256 < b.sha256 ? -1 : 1))
    .filter(({ category }) => (taken[category] = (taken[category] ?? 0) + 1) <= (QUICK[category] ?? QUICK_OTHERS))
}

function olderFiles(): string[] {
  return ["android", "lottiefiles", "skottie", "web"]
    .filter((dir) => existsSync(join(CORPUS, dir)))
    .flatMap((dir) => (readdirSync(join(CORPUS, dir), { recursive: true }) as string[]).map((p) => join(dir, p)))
    .filter((p) => /\.(json|lottie|tgs|zip)$/.test(p) && !p.endsWith("-meta.json"))
    .concat(readdirSync(MADE).filter((p) => p.endsWith(".json") && !p.endsWith(".expected.json")).map((p) => `made/${p}`))
    .sort()
}

function describe(path: string, folder: string): CorpusFile {
  const lottie = readLottie(path)
  const twin = path.replace(/\.json$/, ".expected.json")
  const expected = folder === "made" && existsSync(fileOf(twin)) ? twin : undefined
  const hash = createHash("sha256").update(readFileSync(fileOf(path)))
  if (expected) hash.update(readFileSync(fileOf(expected)))
  const missingAssets: string[] = []
  for (const image of externalImages(path, lottie)) {
    if (image.file) hash.update(readFileSync(image.file))
    else missingAssets.push(image.path)
  }
  const found = features(lottie)
  const count = found.some((f) => MOTION_FEATURES.some((m) => f.startsWith(m))) ? FRAMES_ANIMATED : FRAMES
  return {
    path,
    expected,
    folder,
    hash: hash.digest("hex").slice(0, 16),
    inPoint: lottie.ip,
    rate: lottie.fr || 60,
    length: lottie.op - lottie.ip,
    features: found,
    missingAssets,
    shot: { size: fit(lottie, LONGEST_SIDE), frames: spread(lottie, count) },
    ae: afterEffects(path, lottie),
  }
}

/**
 * At most `side` long, and where both sides come out whole. Players disagree on what to do with a fraction
 * of a pixel, ours stretches the picture over it and others leave a border, and thin lines show it.
 */
export function fit({ w, h }: Size, side: number): Size {
  const long = Math.max(w, h)
  const short = Math.min(w, h)
  let best = { long: side, error: Infinity }
  for (let s = side; s >= side * 0.75 && best.error > 0.01; s--) {
    const error = Math.abs((short * s) / long - Math.round((short * s) / long))
    if (error < best.error - 0.001) best = { long: s, error }
  }
  const other = Math.max(1, Math.round((short * best.long) / long))
  return w >= h ? { w: best.long, h: other } : { w: other, h: best.long }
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
  if (!path.startsWith("lottiefiles/")) return undefined
  const images: Record<number, string> = {}
  for (const name of readdirSync(dir)) {
    const frame = name.startsWith(`${stem}-`) ? /^(\d+)\.png$/.exec(name.slice(stem.length + 1)) : null
    if (frame) images[Number(frame[1])] = join(dirname(path), name)
  }
  const frames = Object.keys(images).map(Number).sort((a, b) => a - b)
  return frames.length ? { size: { w: lottie.w, h: lottie.h }, frames, images } : undefined
}
