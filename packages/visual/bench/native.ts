import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import type { CorpusFile, Size } from "../src/corpus.ts"
import { Engine } from "../src/engine.ts"
import { CORPUS, ENGINE_WASM, OUT, ROOT } from "../src/paths.ts"

/** The engine without a browser, in milliseconds per frame: means, as `cli time` reports them. */
export interface EngineCost {
  native?: { eval: number; raster: number; full: number; parse: number }
  /** Everything a frame needs, in Node, redrawing only what changed. */
  wasm?: number
  error?: string
}

const CLI = join(OUT, "cli")
const LAP = 90

export function buildCli(): void {
  execFileSync("blood", ["build", "cli.main", "--release", "-o", CLI], { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] })
}

export function engineCost(file: CorpusFile, size: Size): EngineCost {
  try {
    const path = join(CORPUS, file.path)
    const out = execFileSync(CLI, ["time", path, "--size", `${size.w}x${size.h}`, "--json"], { encoding: "utf8", timeout: 120_000, stdio: ["ignore", "pipe", "pipe"] })
    const t = JSON.parse(out)
    return { native: { eval: t.eval.mean, raster: t.raster.mean, full: t.full.mean, parse: t.parse }, wasm: wasmCost(path, file, size) }
  } catch (e) {
    return { error: (e as Error).message.split("\n")[0] }
  }
}

function wasmCost(path: string, file: CorpusFile, size: Size): number {
  const animation = new Engine(new WebAssembly.Module(readFileSync(ENGINE_WASM))).load(readFileSync(path))
  animation.resize(size)
  let ms = 0
  for (let lap = 0; lap < 3; lap++) {
    const start = performance.now()
    for (let i = 0; i < LAP; i++) animation.draw(file.inPoint + Math.floor((i * file.length) / LAP), false)
    ms = (performance.now() - start) / LAP
  }
  return ms
}
