import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import type { CorpusFile, Size } from "../src/corpus.ts"
import { Engine } from "../src/engine.ts"
import { imageSupplier } from "../src/images.ts"
import { CORPUS, ENGINE_WASM, OUT, ROOT } from "../src/paths.ts"

/** The engine without a browser, in milliseconds per frame: means over a lap, the best of `ROUNDS`. */
export interface EngineCost {
  native?: { eval: number; raster: number; full: number; parse: number }
  /** Everything a frame needs, in Node, redrawing only what changed. */
  wasm?: number
  error?: string
}

const CLI = join(OUT, "cli")
const LAP = 60
const ROUNDS = 3
const LIMIT_MS = 60_000

export function buildCli(): void {
  execFileSync("blood", ["build", "cli.main", "--release", "-o", CLI], { cwd: ROOT, stdio: ["ignore", "ignore", "inherit"] })
}

export async function engineCost(file: CorpusFile, size: Size): Promise<EngineCost> {
  try {
    const runs = Array.from({ length: ROUNDS }, () => {
      const out = execFileSync(CLI, ["time", join(CORPUS, file.path), "--size", `${size.w}x${size.h}`, "--json"], { encoding: "utf8", timeout: LIMIT_MS, stdio: ["ignore", "pipe", "pipe"] })
      return JSON.parse(out)
    })
    const least = (pick: (run: any) => number) => Math.min(...runs.map(pick))
    const native = { eval: least((t) => t.eval.mean), raster: least((t) => t.raster.mean), full: least((t) => t.full.mean), parse: least((t) => t.parse) }
    return { native, wasm: await wasmCost(file, size) }
  } catch (e) {
    return { error: (e as Error).message.split("\n")[0] }
  }
}

async function wasmCost(file: CorpusFile, size: Size): Promise<number> {
  const animation = new Engine(new WebAssembly.Module(readFileSync(ENGINE_WASM))).load(readFileSync(join(CORPUS, file.path)))
  animation.resize(size)
  const supply = imageSupplier(animation, file.path, [])
  for (let i = 0; i < LAP; i++) await supply(file.inPoint + Math.floor((i * file.length) / LAP))
  let least = Infinity
  for (let lap = 0; lap < ROUNDS + 1; lap++) {
    const start = performance.now()
    for (let i = 0; i < LAP; i++) animation.draw(file.inPoint + Math.floor((i * file.length) / LAP), false)
    least = Math.min(least, (performance.now() - start) / LAP)
  }
  return least
}
