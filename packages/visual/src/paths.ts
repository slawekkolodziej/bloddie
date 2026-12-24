import { mkdirSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

export const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), "..")
export const ROOT = resolve(PACKAGE, "../..")
export const CORPUS = join(ROOT, "corpus")
/** The oracle cache. Point `BLODDIE_REFS` at one folder to share it between copies of the repository. */
export const REFS = process.env.BLODDIE_REFS ?? join(CORPUS, ".refs")
/** Everything this package generates per checkout. Git-ignored. */
export const OUT = join(PACKAGE, "dist")

export function ensureDir(dir: string): string {
  mkdirSync(dir, { recursive: true })
  return dir
}

/** The engine with its modules in one file, which `pnpm build:wasm` makes besides the shipped ones. */
export const ENGINE_WASM = join(ROOT, "packages/player/dist/engine.whole.wasm")
