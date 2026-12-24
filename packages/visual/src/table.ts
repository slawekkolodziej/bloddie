import type { FileResult, Verdict } from "./verdict.ts"

const ORDER: Verdict[] = ["pass", "agree", "fail", "disputed", "lone", "unjudged", "none"]
/** What counts against a group when it's ranked. */
const BAD: Verdict[] = ["fail", "disputed"]

interface Group {
  name: string
  total: number
  bad: number
  counts: Partial<Record<Verdict, number>>
  /** Mean score of its files that aren't fine. */
  score: number
}

export function groupBy(results: FileResult[], keys: (r: FileResult) => string[]): Group[] {
  const groups = new Map<string, FileResult[]>()
  for (const r of results) for (const key of keys(r)) groups.set(key, [...(groups.get(key) ?? []), r])
  return [...groups]
    .map(([name, files]) => {
      const counts: Group["counts"] = {}
      for (const f of files) counts[f.verdict] = (counts[f.verdict] ?? 0) + 1
      const bad = files.filter((f) => BAD.includes(f.verdict))
      const score = bad.reduce((sum, f) => sum + f.score, 0) / (bad.length || 1)
      return { name, total: files.length, bad: bad.length, counts, score }
    })
    .sort((a, b) => b.bad / b.total - a.bad / a.total || b.bad - a.bad || a.name.localeCompare(b.name))
}

/** Nothing about single files, so nobody tunes against them. */
export function printTotals(results: FileResult[]): void {
  table("hold-out", groupBy(results, (r) => [r.folder]), verdictsOf(results))
  table("total", groupBy(results, () => ["all"]), verdictsOf(results))
}

export function printReport(results: FileResult[], limit: number): void {
  const troubled = (groups: Group[], what: string) => {
    const bad = groups.filter((g) => g.bad)
    const left = groups.length - Math.min(bad.length, limit)
    return { shown: bad.slice(0, limit), note: left ? `... and ${left} more ${what}, ${groups.length - bad.length} of them without trouble\n` : "" }
  }
  const verdicts = verdictsOf(results)
  table("folder", groupBy(results, (r) => [r.folder]), verdicts)
  const features = troubled(byImpact(groupBy(results, (r) => (r.features.length ? r.features : ["(plain shapes)"]))), "features")
  table("feature", features.shown, verdicts)
  if (features.note) console.log(features.note)
  const worst = results.filter((r) => BAD.includes(r.verdict)).sort((a, b) => b.score - a.score)
  print([
    ["worst files", "verdict", "score", "closest", "why"],
    ...worst.slice(0, limit).map((r) => [r.path, r.verdict, r.score.toFixed(1), r.closest ?? "", r.error?.split("\n")[0].slice(0, 60) ?? r.features.join(" ").slice(0, 60)]),
  ])
  if (worst.length > limit) console.log(`... and ${worst.length - limit} more; see the report\n`)
  const contested = results.filter((r) => r.contested).length
  if (contested) console.log(`${contested} of the passes match one oracle while the oracles disagree\n`)
  table("total", groupBy(results, () => ["all"]), verdicts)
}

const verdictsOf = (results: FileResult[]) => ORDER.filter((v) => results.some((r) => r.verdict === v))

function table(title: string, groups: Group[], verdicts: Verdict[]): void {
  print([
    [title, "files", ...verdicts, "bad", "avg score"],
    ...groups.map((g) => [
      g.name, `${g.total}`, ...verdicts.map((v) => `${g.counts[v] ?? ""}`),
      `${Math.round((100 * g.bad) / g.total)}%`, g.bad ? g.score.toFixed(1) : "",
    ]),
  ])
}

/** Rate alone would put every feature that a single bad file uses on top. */
const byImpact = (groups: Group[]) => groups.toSorted((a, b) => (b.bad * b.bad) / b.total - (a.bad * a.bad) / a.total)

function print(rows: string[][]): void {
  const widths = rows[0].map((_, c) => Math.max(...rows.map((r) => r[c].length)))
  const line = (row: string[]) => row.map((cell, c) => (c === 0 || Number.isNaN(parseFloat(cell)) ? cell.padEnd(widths[c]) : cell.padStart(widths[c]))).join("  ")
  console.log(`${rows.map(line).join("\n")}\n`)
}
