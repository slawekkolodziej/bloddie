import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { PACKAGE } from "./paths.ts"
import type { FileResult, Verdict } from "./verdict.ts"

const FILE = join(PACKAGE, "baseline.json")
/** A score has to get worse by more than this many points, and by a tenth, to count. */
const SLACK = 0.5
const RANK: Verdict[] = ["pass", "unjudged", "disputed", "fail"]

type Baseline = Record<string, [verdict: Verdict, score: number]>

const read = (): Baseline => (existsSync(FILE) ? JSON.parse(readFileSync(FILE, "utf8")) : {})

/** Replaces the entries of the files that ran, so a filtered run updates only those. */
export function updateBaseline(results: FileResult[]): void {
  const next = read()
  for (const r of results) next[r.path] = [r.verdict, r.score]
  const lines = Object.keys(next).sort().map((path) => `  ${JSON.stringify(path)}: ${JSON.stringify(next[path])}`)
  writeFileSync(FILE, `{\n${lines.join(",\n")}\n}\n`)
}

export interface Changes {
  regressions: string[]
  improvements: number
}

export function compareToBaseline(results: FileResult[]): Changes {
  const baseline = read()
  if (!Object.keys(baseline).length) throw new Error("there is no baseline.json; make one with --update-baseline")
  const changes: Changes = { regressions: [], improvements: 0 }
  for (const r of results) {
    const before = baseline[r.path]
    if (!before) continue
    const [verdict, score] = before
    const step = RANK.indexOf(r.verdict) - RANK.indexOf(verdict)
    const worse = r.score > score + SLACK && r.score > score * 1.1
    if (step > 0 || (step === 0 && worse)) changes.regressions.push(`${r.path}: ${verdict} ${score}% -> ${r.verdict} ${r.score}%${r.error ? ` (${r.error})` : ""}`)
    else if (step < 0) changes.improvements++
  }
  return changes
}
