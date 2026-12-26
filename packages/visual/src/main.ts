import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { compareToBaseline, updateBaseline } from "./baseline.ts"
import { listCorpus } from "./corpus.ts"
import { writeHtml } from "./html.ts"
import { DETAILED, dropOldVersions, ORACLES, type Renderer, RENDERERS, renderMissing } from "./oracles.ts"
import { ENGINE_WASM, ensureDir, OUT, ROOT } from "./paths.ts"
import { buildScorer } from "./score.ts"
import { printReport, printTotals } from "./table.ts"
import { judgeAll } from "./verdict.ts"

const USAGE = `usage: pnpm visual [filter] [options]
  filter              part of a path, or a feature tag such as shape:trim

Which files (see docs/corpus.md); without any of these, the older folders plus the --quick files:
  --quick             a fixed 200 of the files in real use, some of every category
  --all               everything but the hold-out
  --kind K            real or suite
  --category C        website, icon, loader, ...
  --pick P            broad or targeted
  --batch N           what came to the list in the Nth round; 1 is the oldest
  --holdout           the hold-out files, as totals only

  --oracles           compare the oracles with each other, without the engine
  --baseline          fail if a file got worse than baseline.json says
  --update-baseline   record the results in baseline.json
  --retry             try again what an oracle failed at before
  --tiny              judge packages/tiny instead of the engine
  --no-build          use the engine that's there
  --workers N         processes at a time (8)
  --limit N           how many of the worst files to print (25)`

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    quick: { type: "boolean", default: false },
    all: { type: "boolean", default: false },
    holdout: { type: "boolean", default: false },
    kind: { type: "string" },
    category: { type: "string" },
    pick: { type: "string" },
    batch: { type: "string" },
    oracles: { type: "boolean", default: false },
    baseline: { type: "boolean", default: false },
    "update-baseline": { type: "boolean", default: false },
    retry: { type: "boolean", default: false },
    tiny: { type: "boolean", default: false },
    "no-build": { type: "boolean", default: false },
    workers: { type: "string", default: "8" },
    limit: { type: "string", default: "25" },
    help: { type: "boolean", default: false },
  },
})

if (options.help) console.log(USAGE)
else process.exitCode = await main()

async function main(): Promise<number> {
  const { quick, all, holdout, kind, category, pick, batch } = options
  if (holdout && (quick || all || positionals.length)) throw new Error("--holdout takes no filter but --kind, --category, --pick and --batch")
  const scope = holdout ? "holdout" : quick ? "quick" : all ? "all" : "usual"
  const { files, unreadable, absent } = listCorpus({ filter: positionals[0], scope, kind, category, pick, batch })
  if (absent) console.log(`${absent} listed files are not here; scripts/fetch-corpus.sh gets them`)
  if (unreadable.length) console.log(`${unreadable.length} files are not readable${holdout ? "" : `:\n  ${unreadable.join("\n  ")}`}\n`)
  if (!files.length) {
    console.error("nothing in the corpus matches")
    return 2
  }
  const workers = Number(options.workers)
  const pool = { workers, timeoutMs: 60_000, retry: options.retry }
  buildScorer()
  const engine = options.oracles ? undefined : prepareEngine()
  for (const oracle of ORACLES) for (const renderer of [RENDERERS[oracle], DETAILED[oracle]]) await renderMissing(renderer, files, pool)
  dropOldVersions()
  if (engine) await renderMissing(engine, files, { ...pool, timeoutMs: 20_000 })

  const results = await judgeAll(files, engine, workers)
  if (holdout) {
    printTotals(results)
    return 0
  }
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

/** The build's hash, with what plays the browser for it, is the cache key: an engine is never judged by another one's frames. */
function prepareEngine(): Renderer {
  if (options.tiny) return prepareTiny()
  if (!options["no-build"]) execFileSync("pnpm", ["-s", "build:wasm"], { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] })
  const dir = ensureDir(join(OUT, "engine"))
  const hash = createHash("sha256").update(readFileSync(ENGINE_WASM))
  for (const name of ["glyphs.ts", "skia.ts"]) hash.update(readFileSync(join(import.meta.dirname, name)))
  const key = hash.digest("hex").slice(0, 12)
  for (const old of readdirSync(dir)) if (old !== key) rmSync(join(dir, old), { recursive: true })
  return { name: "engine", key, worker: "engine.ts", dir }
}

function prepareTiny(): Renderer {
  const dist = process.env.TINY_DIST ?? join(ROOT, "packages/core/dist/compiled")
  if (!options["no-build"]) execFileSync("sh", ["-c", "scripts/build-precompile.sh && node packages/tiny/build.ts"], { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] })
  const hash = createHash("sha256")
  const backend = process.env.TINY_BACKEND ?? "raster"
  for (const name of readdirSync(dist).sort()) if (/\.(test\.js|wasm)$/.test(name)) hash.update(readFileSync(join(dist, name)))
  for (const name of ["dist/precompile.wasm", "src/compiled.ts"]) hash.update(readFileSync(join(ROOT, "packages/core", name)))
  const dir = ensureDir(join(OUT, ["tiny", backend, ...(process.env.TINY_BROWSER ? [process.env.TINY_BROWSER] : [])].join("-")))
  const key = hash.digest("hex").slice(0, 12)
  for (const old of readdirSync(dir)) if (old !== key) rmSync(join(dir, old), { recursive: true })
  return { name: "tiny", key, worker: "tiny.ts", dir }
}
