/**
 * Builds the live `.riv` translator wasm (`riv.wasm` and its on-demand `riv-*.wasm` modules) into `packages/player/dist/`.
 * Both compiled and live `.riv` animations run directly in the single unified player (`engine.wasm` + `reel.wasm` + `acts.wasm`).
 * `--js` skips the wasm build.
 */
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { brotliCompressSync, gzipSync } from 'node:zlib'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const live = process.argv.includes('--live')
const outdir = here('../player/dist')

// Remove legacy standalone Rive canvas/sheet artifacts if present.
rmSync(here('../core/dist/riv'), { recursive: true, force: true })
for (const old of ['riv.js', 'riv.d.ts', 'riv-worker.js', 'riv-score.js']) rmSync(`${outdir}/${old}`, { force: true })

if (!live || process.argv.includes('--js')) process.exit(0)

mkdirSync(outdir, { recursive: true })
await promisify(execFile)('sh', ['scripts/build-translator.sh', outdir], { cwd: here('../..') })

const limits: Record<string, number> = {
  'riv.wasm': 103.4,
  'riv-sound.wasm': 2.2,
  'riv-watermark.wasm': 1.55,
  'riv-text.wasm': 38.5,
  'riv-layouts.wasm': 24,
  'riv-data.wasm': 11,
  'riv-nested.wasm': 11.5,
}
let over = false
for (const [name, limit] of Object.entries(limits)) {
  if (!existsSync(`${outdir}/${name}`)) continue
  const data = readFileSync(`${outdir}/${name}`)
  const size = gzipSync(data, { level: 9 }).length / 1024
  over ||= size > limit
  console.log(`${name.padEnd(20)} ${size.toFixed(2).padStart(7)} KB gzip of ${limit}, ${(brotliCompressSync(data).length / 1024).toFixed(2).padStart(7)} KB brotli ${size > limit ? 'OVER BUDGET' : 'ok'}`)
}
if (over) process.exit(1)
