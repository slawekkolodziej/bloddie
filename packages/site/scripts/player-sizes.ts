import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { gzipSync } from 'node:zlib'
import { EXPR, FX, moduleUrls, RARE, WARP, ZIP } from '../../player/src/worker/modules.ts'

/** What the browser loads, in words for the page, and its bytes with gzip. */
export type Parts = (readonly [name: string, bytes: number])[]

const lottie = (name: string) => gzipSync(readFileSync(createRequire(import.meta.url).resolve(`lottie-web/build/player/${name}.min.js`)), { level: 9 }).length
/**
 * What else plays the original, with gzip, and scripts minified. Measured on 2026-12-27: @rive-app/canvas-lite and canvas 2.61.0, dotlottie-web 0.85.0.
 * Rive's lite player draws no texts and layouts, and the light one of lottie-web has no effects and expressions.
 */
const others = {
  riveLite: ['Rive lite', 61161 + 387563], rive: ['Rive', 95508 + 1015186], dotLottie: ['dotLottie', 32926 + 494357],
  light: ['lottie-web light', lottie('lottie_light')], lottie: ['lottie-web', lottie('lottie')],
} as const

/** The parts of each player, on a page with one animation and an empty cache. */
export function playerSizes(workerOf: (build: string) => string, workerFor: (build: string) => string) {
  const dist = new URL('.', import.meta.resolve('bloddie/optimized'))
  const size = (...names: string[]) => names.reduce((sum, name) => sum + gzipSync(readFileSync(new URL(name, dist)), { level: 9 }).length, 0)
  const parts = (page: string[], worker: string, wasm: string): Parts => [['page script', size(...page)], ['worker script', size(worker)], ['engine', size(wasm)]]
  const wasmIn = (folder: string) => readdirSync(new URL(folder, dist)).filter(name => name.endsWith('.wasm')).map(name => name.slice(0, -5))
  const players: Record<string, Parts> = { engine: parts(['index.js', 'element.js'], 'worker.js', 'engine.wasm') }
  for (const build of wasmIn('plugins/compiled/')) players[build] = parts(['plugins/compiled/page.js'], `plugins/compiled/${workerOf(build)}.js`, `plugins/compiled/${build}.wasm`)
  for (const build of wasmIn('plugins/riv/')) players[build] = parts(['plugins/riv/page.js'], `plugins/${workerFor(build)}`, `plugins/riv/${build}.wasm`)
  const scripts: Record<string, string[]> = { text: ['fonts.js'], images: ['images.js'], machine: ['machine.js', 'interact.js'], sound: ['sound.js'] }
  const names: Record<keyof typeof moduleUrls, string> = {
    shapes: 'more shapes', fx: 'effects', text: 'text', zip: 'unpacking', warp: 'rare effects', expr: 'expressions',
    images: 'images', sound: 'sound', machine: 'state machine', rare: 'very rare effects',
  }
  const modules = Object.entries(names).map(([file, name]) => [name, size(`${file}.wasm`, ...scripts[file] ?? [])] as const)
  // A preview loads these and the engine of the player that a build would take.
  const preview = parts(['riv.js'], 'riv-worker.js', 'riv.wasm').map(([name, bytes]) => [name === 'engine' ? 'translator' : name, bytes] as const)
  const previewModules = ['text', 'layouts', 'data', 'nested'].map(name => [name === 'nested' ? 'nested artboards' : name, size(`riv-${name}.wasm`)] as const)
  return { players, modules, preview, previewModules, others, zip: ZIP, rich: FX | WARP | EXPR | RARE }
}
