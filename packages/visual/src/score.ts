import { execFileSync, spawn } from "node:child_process"
import { join } from "node:path"
import { OUT, ROOT } from "./paths.ts"

const SCORER = join(OUT, "score")

/** One frame: renderings to compare with each other, the engine's first when there is one. */
export interface ScoreJob {
  images: string[]
  /** Where to draw how the first image differs from the one closest to it. */
  heatmap?: string
}

export interface Pair {
  a: number
  b: number
  /** Clearly wrong pixels, as a percentage of the pixels where either image has content. */
  wrong: number
  /** Most clearly wrong pixels in any 32x32 window. */
  peak: number
  /** Mean error over the same pixels, 0 to 100. */
  mean: number
}

export interface Scores {
  /** Pixels of each image that are visible and not flat background. */
  ink: number[]
  pairs: Pair[]
}

/** The least area errors are measured against, so a speck in a nearly empty frame isn't 100% wrong. */
const MIN_INK = 0.005

export function buildScorer(): void {
  execFileSync("blood", ["build", "score.main", "--release", "-o", SCORER], { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] })
}

/** Scores in the order of `jobs`. The math is in blood/score. */
export async function scoreAll(jobs: ScoreJob[], pixels: (job: number) => number, processes: number): Promise<Scores[]> {
  const shards = Array.from({ length: Math.min(processes, jobs.length) }, (_, s) => jobs.flatMap((_, i) => (i % processes === s ? [i] : [])))
  const results: Scores[] = []
  await Promise.all(
    shards.map(async (indices) => {
      const lines = await runScorer(indices.map((i) => [jobs[i].heatmap ?? "-", ...jobs[i].images].join("\t")))
      indices.forEach((job, n) => (results[job] = parse(lines[n], pixels(job))))
    }),
  )
  return results
}

function runScorer(input: string[]): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(SCORER, { stdio: ["pipe", "pipe", "inherit"] })
    let output = ""
    child.stdout.setEncoding("utf8").on("data", (chunk) => (output += chunk))
    child.on("error", reject)
    child.on("close", (code) => {
      const lines = output.trimEnd().split("\n")
      if (code === 0 && lines.length === input.length) resolve(lines)
      else reject(new Error(`scorer exited with ${code} after ${lines.length} of ${input.length} frames`))
    })
    child.stdin.end(input.join("\n"))
  })
}

function parse(line: string, pixels: number): Scores {
  const answer = JSON.parse(line) as { ink: number[]; pairs: number[][]; error?: string }
  if (answer.error) throw new Error(answer.error)
  const pairs = answer.pairs.map(([a, b, ink, wrong, peak, error]) => {
    const area = Math.max(ink, pixels * MIN_INK)
    return { a, b, wrong: round((100 * wrong) / area), peak, mean: round((100 * error) / 255 / area) }
  })
  return { ink: answer.ink, pairs }
}

const round = (x: number) => Math.round(x * 100) / 100
