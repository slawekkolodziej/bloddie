import { existsSync, writeFileSync } from "node:fs"
import { cpus } from "node:os"
import { dirname, join } from "node:path"
import { parseArgs } from "node:util"
import { type CorpusFile, fit, listCorpus } from "../src/corpus.ts"
import { packageFile, RENDERERS, renderMissing } from "../src/oracles.ts"
import { CORPUS, ENGINE_WASM, ensureDir, OUT, PACKAGE } from "../src/paths.ts"
import { buildScorer } from "../src/score.ts"
import { serveStatic } from "../src/server.ts"
import { openBrowser } from "./browser.ts"
import { frameCosts } from "./frames.ts"
import { loadCosts } from "./loading.ts"
import { buildCli, engineCost } from "./native.ts"
import { type BenchResults, writeReport } from "./report.ts"

/** Both oracles agree on these, so every player is asked for the same, known picture. */
const FILES = [
  "simple_loader", "play,_pause", "xuanwheel_logo", "gradient_animated_background", "a_mountain",
  "notification_request", "coding_ape", "tractor", "construction_site", "books",
].map((name) => `android/lottiefiles/${name}.json`)
const PLAYERS = ["bloddie", "lottie-web svg", "lottie-web canvas", "skottie cpu", "skottie webgl", "dotlottie-web", "thorvg sw", "thorvg sw-lite"]
const LOADED = "android/lottiefiles/xuanwheel_logo.json"
/** Chrome's stand-in for a mid-range phone. It slows the main thread only, not workers. */
const THROTTLE = 4

const { values: options } = parseArgs({
  options: {
    size: { type: "string", default: "400" },
    file: { type: "string" },
    software: { type: "boolean", default: false },
  },
})

const page = (style: string) => `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;${style}}canvas{display:block}</style><div id="stage"></div>
<script>longTasks = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) longTasks.push(e.duration) }).observe({ type: "longtask", buffered: true })</script>`

buildScorer()
buildCli()
const every = new Map(listCorpus().files.map((f) => [f.path, f]))
const files = FILES.filter((path) => !options.file || path.includes(options.file)).map((path) => every.get(path)!)
const side = Number(options.size)
const sized = files.map((file): CorpusFile => ({ ...file, shot: { ...file.shot, size: fit(file.shot.size, side) } }))
for (const oracle of Object.values(RENDERERS)) await renderMissing(oracle, sized, { workers: 8, timeoutMs: 60_000, retry: false })

const npm = dirname(dirname(packageFile("lottie-web", "package.json")))
const dist = dirname(ENGINE_WASM)
const server = await serveStatic(
  { "/npm/": npm, "/player/": dist, "/bench/": join(PACKAGE, "bench"), "/src/": join(PACKAGE, "src"), "/corpus/": CORPUS },
  { "/frames": page("background:transparent;overflow:hidden"), "/loading": page("") },
  { gzip: true },
)
const b = await openBrowser({ software: options.software })
try {
  console.log(`GPU: ${b.gpu.accelerated ? "in use" : "NOT in use, everything below is software-rendered"} (${b.gpu.renderer})`)
  const results: BenchResults = {
    machine: cpus()[0].model, browser: b.browser.version(), gpu: b.gpu, side, frames: {}, engine: {}, loading: {},
  }
  for (const file of sized) {
    process.stderr.write(`${file.path}\n`)
    results.engine[file.path] = engineCost(file, file.shot.size)
    results.frames[file.path] = await frameCosts(b, server.origin, file, file.shot.size, PLAYERS)
  }
  const shipped = existsSync(join(dist, "element.js")) ? ["bloddie element"] : []
  const loaded = every.get(LOADED)!
  const names = [...shipped, ...PLAYERS.filter((p) => p !== "bloddie")]
  for (const throttle of [1, THROTTLE]) results.loading[`${throttle}x`] = await loadCosts(b, server, loaded, loaded.shot.size, names, throttle)
  writeFileSync(join(ensureDir(OUT), `bench-${side}.json`), JSON.stringify(results, null, 1))
  console.log(writeReport(results))
} finally {
  await b.close()
  server.close()
}
