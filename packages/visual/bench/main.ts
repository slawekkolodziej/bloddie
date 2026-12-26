import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { cpus, loadavg, tmpdir } from "node:os"
import { dirname, extname, join } from "node:path"
import { parseArgs } from "node:util"
import { type CorpusFile, findImage, fit, listCorpus, readLottie } from "../src/corpus.ts"
import { packageFile, RENDERERS, renderMissing } from "../src/oracles.ts"
import { ENGINE_WASM, ensureDir, OUT, PACKAGE } from "../src/paths.ts"
import { buildScorer } from "../src/score.ts"
import { serveStatic } from "../src/server.ts"
import { Browsers, type Mode, MODES } from "./browser.ts"
import { frameCosts } from "./frames.ts"
import { loadCosts } from "./loading.ts"
import { buildCli, engineCost } from "./native.ts"
import { type BenchResults, writeReport } from "./report.ts"
import { compile, pack } from "../../tiny/compile.ts"
import { buildFor } from "../../tiny/parts.ts"

const PLAYERS = ["bloddie", "bloddie raster", "bloddie canvas", "bloddie page", "lottie-web svg", "lottie-web canvas", "skottie cpu", "skottie webgl", "dotlottie-web", "thorvg sw", "thorvg sw-lite"]
/** Chrome's stand-in for a mid-range phone. It slows the main thread only, not workers. */
const THROTTLE = 4

const { values: options } = parseArgs({
  options: {
    size: { type: "string", default: "400" },
    /** Files with effects, as large as a player draws by default. */
    large: { type: "boolean", default: false },
    /** Parts of paths, separated by commas. */
    file: { type: "string" },
    mode: { type: "string", default: "headless" },
    /** Some of the players, separated by commas. */
    players: { type: "string" },
    /** Leaves out page loads and the engine alone, which are the same in every mode. */
    "only-frames": { type: "boolean", default: false },
    /** Files still to do when the time is up are left out, and the report says so. */
    minutes: { type: "string", default: "60" },
  },
})
const mode = options.mode as Mode
if (!MODES.includes(mode)) throw new Error(`--mode is one of ${MODES.join(", ")}`)
const deadline = Date.now() + Number(options.minutes) * 60_000

const page = (style: string) => `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;${style}}canvas{display:block}</style><div id="stage"></div>
<script>longTasks = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) longTasks.push(e.duration) }).observe({ type: "longtask", buffered: true })</script>`

buildScorer()
if (!options["only-frames"]) buildCli()
const paths = (JSON.parse(readFileSync(join(PACKAGE, options.large ? "bench/large.json" : "bench/files.json"), "utf8")) as string[]).filter((p) => !options.file || options.file.split(",").some((part) => p.includes(part)))
const every = new Map(listCorpus({ scope: "all" }).files.map((f) => [f.path, f]))
/** What `maxPixels` was when the numbers in the README were measured. */
const LARGE = 2_073_600
const side = options.large ? "large" : Number(options.size)
const sizeOf = ({ w, h }: { w: number; h: number }) => fit({ w, h }, side === "large" ? Math.floor(Math.sqrt((LARGE * Math.max(w, h)) / Math.min(w, h))) : side)
const sized = paths.flatMap((path): CorpusFile[] => {
  const file = every.get(path)
  return file ? [{ ...file, shot: { ...file.shot, size: sizeOf(file.shot.size) } }] : []
})
if (!sized.length) throw new Error("none of the benchmark's files are in the corpus; see docs/corpus.md")
for (const oracle of Object.values(RENDERERS)) await renderMissing(oracle, sized, { workers: 8, timeoutMs: 60_000, retry: false })

const COMPILED = join(PACKAGE, "../core/dist/compiled")
const compiled = mkdtempSync(join(tmpdir(), "bench-fl."))
const npm = dirname(dirname(packageFile("lottie-web", "package.json")))
const dist = process.env.PLAYER_DIST ?? dirname(ENGINE_WASM)
/** Every player gets plain JSON, because only some read archives. */
const pages: Record<string, string> = { "/frames": page("background:transparent;overflow:hidden"), "/loading": page("") }
const server = await serveStatic({ "/npm/": npm, "/player/": dist, "/bench/": join(PACKAGE, "bench"), "/src/": join(PACKAGE, "src"), "/compiled/": COMPILED, "/fl/": compiled }, pages, { gzip: true })
const browsers = new Browsers(mode)
const players = options.players?.split(",") ?? PLAYERS

/** For the players of compiled animations. */
async function compileFor(json: string): Promise<void> {
  writeFileSync(join(compiled, "in.json"), json)
  const film = await compile(join(compiled, "in.json")).catch(() => undefined)
  if (film) writeFileSync(join(compiled, "a.fl"), pack(film.data))
  writeFileSync(join(compiled, "info.json"), JSON.stringify({ build: film && buildFor(film.facts) }))
}

/** With its pictures inside, so that every player gets them in the same way. */
function selfContained(path: string): string {
  const lottie = readLottie(path)
  for (const asset of (lottie.assets ?? []) as any[]) {
    if (typeof asset.p !== "string" || asset.p.startsWith("data:")) continue
    const { file } = findImage(path, (asset.u ?? "") + asset.p)
    if (!file) continue
    const type = extname(file).slice(1).toLowerCase().replace("jpg", "jpeg")
    Object.assign(asset, { u: "", e: 1, p: `data:image/${type};base64,${readFileSync(file).toString("base64")}` })
  }
  return JSON.stringify(lottie)
}

let results: BenchResults | undefined
/** Whatever happens, what was measured gets printed and no browser stays behind. */
function finish(code: number): never {
  browsers.kill()
  if (results && Object.keys(results.frames).length) {
    writeFileSync(join(ensureDir(OUT), `bench-${mode}-${side}.json`), JSON.stringify(results, null, 1))
    console.log(writeReport(results))
  }
  process.exit(code)
}
process.on("SIGINT", () => finish(130))
process.on("SIGTERM", () => finish(143))
// Time limits on single steps should make this unnecessary.
setTimeout(() => finish(1), deadline - Date.now() + 5 * 60_000).unref()

try {
  const { browser, gpu } = await browsers.get()
  console.log(`chrome://gpu: ${Object.entries(gpu).map(([name, value]) => `${name} ${value}`).join("; ")}`)
  if (!gpu.accelerated && mode !== "software") throw new Error("the browser does not draw and composite on the GPU, so these would be the wrong numbers")
  results = { mode, machine: cpus()[0].model, browser: browser.version(), gpu, side, load: [loadavg()[0]], planned: sized.length, frames: {}, engine: {}, loading: {} }
  // The median file by size stands for page loads.
  const loaded = sized.toSorted((a, b) => JSON.stringify(readLottie(a.path)).length - JSON.stringify(readLottie(b.path)).length)[sized.length >> 1]
  results.loaded = loaded.path
  pages["/animation.json"] = selfContained(loaded.path)
  const alone = !options["only-frames"]
  const shipped = existsSync(join(dist, "element.js")) ? ["bloddie element"] : []
  const names = [...shipped, ...PLAYERS.filter((p) => !p.startsWith("bloddie"))]
  if (alone) for (const throttle of [1, THROTTLE]) results.loading[`${throttle}x`] = await loadCosts(browsers, server, loaded, loaded.shot.size, names, throttle)

  for (const [i, file] of sized.entries()) {
    if (Date.now() > deadline) break
    console.error(`${i + 1}/${sized.length} ${file.path}, load ${loadavg()[0].toFixed(0)}`)
    results.load.push(loadavg()[0])
    pages["/animation.json"] = selfContained(file.path)
    if (players.some((p) => / (raster|canvas)$/.test(p))) await compileFor(pages["/animation.json"])
    if (alone) results.engine[file.path] = await engineCost(file, file.shot.size)
    const frames = await frameCosts(browsers, server.origin, file, file.shot.size, players)
    results.frames[file.path] = frames
    writeFileSync(join(ensureDir(OUT), `bench-${mode}-${side}.json`), JSON.stringify(results, null, 1))
  }
  finish(0)
} catch (e) {
  console.error(e)
  finish(1)
}
