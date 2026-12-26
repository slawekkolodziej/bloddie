import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { join } from "node:path"
import type { CorpusFile, Shot, Size } from "./corpus.ts"
import { MOTION_BLUR } from "./features.ts"
import { ensureDir, REFS } from "./paths.ts"
import { type Outcome, runPool } from "./pool.ts"

const require = createRequire(import.meta.url)
const version = (name: string): string => JSON.parse(readFileSync(packageFile(name, "package.json"), "utf8")).version

/** Packages with an `exports` map hide their files from `require.resolve`. */
export function packageFile(name: string, file: string): string {
  for (const dir of require.resolve.paths(name)!) if (existsSync(join(dir, name, file))) return join(dir, name, file)
  throw new Error(`${name}/${file} is not installed; run pnpm install`)
}

/** Later versions of Skottie have none, and lottie-web never had, so this one draws the files that ask for it. */
export const WITH_MOTION_BLUR = "canvaskit-with-motion-blur"
const withMotionBlur = version(WITH_MOTION_BLUR)

export interface Renderer {
  name: string
  /** Part of the cache key. Bump the suffix when the worker's own output changes. */
  key: string
  worker: string
  dir: string
  /** Draws this many times larger along each side, and averages. 1 if missing. */
  detail?: number
}

export const ORACLES = ["lottie-svg", "lottie-canvas", "skottie"] as const
export type OracleName = (typeof ORACLES)[number]

const lottieWeb = `${version("lottie-web")}-4`
export const RENDERERS: Record<OracleName, Renderer> = {
  "lottie-svg": { name: "lottie-svg", key: `lottie-svg@${lottieWeb}`, worker: "lottie-web.ts", dir: REFS },
  "lottie-canvas": { name: "lottie-canvas", key: `lottie-canvas@${lottieWeb}`, worker: "lottie-web.ts", dir: REFS },
  skottie: { name: "skottie", key: `skottie@${version("canvaskit-wasm")}-4`, worker: "skottie.ts", dir: REFS },
}

/** The same oracles, large and averaged: what their pictures would be with exact edges. See README.md. */
const DETAIL = 4
export const DETAILED = Object.fromEntries(
  ORACLES.map((o) => [o, { ...RENDERERS[o], key: `${RENDERERS[o].key}x${DETAIL}`, detail: DETAIL }]),
) as Record<OracleName, Renderer>

/**
 * Deletes what earlier versions of the oracles drew, but for the last one, which another copy of the repository may
 * still use.
 */
export function dropOldVersions(): void {
  const large = new RegExp(`x${DETAIL}$`)
  for (const oracle of ORACLES) {
    const old = readdirSync(ensureDir(REFS)).filter((name) => name.startsWith(`${oracle}@`) && name.replace(large, "") !== RENDERERS[oracle].key)
    const age = (name: string) => statSync(join(REFS, name)).mtimeMs
    const last = old.sort((a, b) => age(b) - age(a))[0]?.replace(large, "")
    for (const name of old) if (name.replace(large, "") !== last) rmSync(join(REFS, name), { recursive: true })
  }
}

export interface RenderJob {
  renderer: string
  path: string
  inPoint: number
  size: Size
  detail: number
  frames: number[]
  outDir: string
}

export interface RenderResult {
  warnings: string[]
}

/** What the cache remembers next to the PNGs, failures included. */
interface Record_ {
  status: Outcome<unknown>["status"]
  path: string
  frames: number[]
  error?: string
  warnings?: string[]
}

export interface Rendering {
  status: Outcome<unknown>["status"]
  error?: string
  warnings: string[]
  image(frame: number): string
}

export function renderDir(renderer: Renderer, file: CorpusFile, size: Size): string {
  const other = renderer.name === "skottie" && file.features.includes(MOTION_BLUR) ? `-${withMotionBlur}` : ""
  return join(renderer.dir, renderer.key, `${size.w}x${size.h}`, file.hash + other)
}

export function rendering(renderer: Renderer, file: CorpusFile, size: Size): Rendering | undefined {
  const dir = renderDir(renderer, file, size)
  const record = readRecord(dir)
  return record && { status: record.status, error: record.error, warnings: record.warnings ?? [], image: (f) => join(dir, `${f}.png`) }
}

function readRecord(dir: string): Record_ | undefined {
  const file = join(dir, "record.json")
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined
}

/** Renders whatever the cache lacks. A recorded failure counts as cached unless `retry` is set. */
export async function renderMissing(
  renderer: Renderer,
  files: CorpusFile[],
  options: { workers: number; timeoutMs: number; retry: boolean },
): Promise<void> {
  const jobs = new Map<string, RenderJob>()
  const oracle = (ORACLES as readonly string[]).includes(renderer.name)
  const plan = (file: CorpusFile, { size, frames }: Shot) => {
    const outDir = renderDir(renderer, file, size)
    const record = readRecord(outDir)
    if (record && record.status !== "ok" && !options.retry) return
    const known = record?.status === "ok" ? record.frames : []
    if (frames.every((f) => known.includes(f))) return
    const all = [...new Set([...known, ...frames])].sort((a, b) => a - b)
    jobs.set(outDir, { renderer: renderer.name, path: (oracle && file.expected) || file.path, inPoint: file.inPoint, size, detail: renderer.detail ?? 1, frames: all, outDir })
  }
  for (const file of files) {
    plan(file, file.shot)
    if (file.ae) plan(file, file.ae)
  }
  if (!jobs.size) return
  let done = 0
  const spent: string[] = []
  await runPool<RenderJob, RenderResult>(renderer.worker, [...jobs.values()], {
    ...options,
    onDone(job, outcome) {
      progress(`${renderer.name}${renderer.detail ? ` x${renderer.detail}` : ""} ${++done}/${jobs.size}`, done === jobs.size)
      if (outcome.status === "spent") return void spent.push(outcome.error)
      const record: Record_ = { status: outcome.status, path: job.path, frames: job.frames }
      if (outcome.status === "ok") record.warnings = outcome.result.warnings
      else record.error = outcome.error
      writeFileSync(join(ensureDir(job.outDir), "record.json"), JSON.stringify(record))
    },
  })
  // Not in the cache, so the next run draws them.
  if (spent.length) throw new Error(`${renderer.name}: ${spent.length} files could not be drawn, not even in a new process (${spent[0]}). Run it again.`)
}

export function progress(text: string, last: boolean): void {
  if (process.stderr.isTTY) process.stderr.write(`\r\x1b[K${text}${last ? "\n" : ""}`)
  else if (last) process.stderr.write(`${text}\n`)
}
