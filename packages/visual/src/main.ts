import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { compareToBaseline, updateBaseline } from "./baseline.ts"
import { listCorpus } from "./corpus.ts"
import { ENGINE_WASM } from "./engine.ts"
import { writeHtml } from "./html.ts"
import { ORACLES, type Renderer, RENDERERS, renderMissing } from "./oracles.ts"
import { ensureDir, OUT, ROOT } from "./paths.ts"
import { buildScorer } from "./score.ts"
import { printReport } from "./table.ts"
import { judgeAll } from "./verdict.ts"

const USAGE = `usage: pnpm visual [filter] [options]
  filter              part of a path, or a feature tag such as shape:trim
  --oracles           compare the oracles with each other, without the engine
  --baseline          fail if a file got worse than baseline.json says
  --update-baseline   record the results in baseline.json
  --retry             try again what an oracle failed at before
  --no-build          use the engine.wasm that's there
  --workers N         processes at a time (8)
  --limit N           how many of the worst files to print (25)`

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    oracles: { type: "boolean", default: false },
    baseline: { type: "boolean", default: false },
    "update-baseline": { type: "boolean", default: false },
    retry: { type: "boolean", default: false },
    "no-build": { type: "boolean", default: false },
    workers: { type: "string", default: "8" },
    limit: { type: "string", default: "25" },
    help: { type: "boolean", default: false },
  },
})

if (options.help) console.log(USAGE)
else process.exitCode = await main()

async function main(): Promise<number> {
  const files = listCorpus(positionals[0])
  if (!files.length) {
    console.error(`nothing in the corpus matches ${positionals[0]}`)
    return 2
  }
  const workers = Number(options.workers)
  const pool = { workers, timeoutMs: 60_000, retry: options.retry }
  buildScorer()
  const engine = options.oracles ? undefined : prepareEngine()
  for (const oracle of ORACLES) await renderMissing(RENDERERS[oracle], files, pool)
  if (engine) await renderMissing(engine, files, { ...pool, timeoutMs: 20_000 })

  const results = await judgeAll(files, engine, workers)
  printReport(results, Number(options.limit))
  writeFileSync(join(ensureDir(OUT), "results.json"), JSON.stringify(results, null, 1))
  console.log(`${join(OUT, "results.json")}\n${writeHtml(results)}`)

  if (options["update-baseline"]) updateBaseline(results)
  if (!options.baseline) return 0
  const { regressions, improvements } = compareToBaseline(results)
  console.log(`\n${regressions.length} regressions, ${improvements} better than the baseline`)
  for (const line of regressions) console.log(`  ${line}`)
  return regressions.length ? 1 : 0
}

/** The build's hash is its cache key, so an engine is never judged by another one's frames. */
function prepareEngine(): Renderer {
  if (!options["no-build"]) execFileSync("pnpm", ["-s", "build:wasm"], { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] })
  const dir = ensureDir(join(OUT, "engine"))
  const key = createHash("sha256").update(readFileSync(ENGINE_WASM)).digest("hex").slice(0, 12)
  for (const old of readdirSync(dir)) if (old !== key) rmSync(join(dir, old), { recursive: true })
  return { name: "engine", key, worker: "engine.ts", dir }
}
