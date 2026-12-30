import { readFileSync, readdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { EXPR, FX, moduleUrls, RARE, SOUND, WARP, ZIP } from '../../player/src/worker/modules.ts'

/** What the browser loads, in words for the page, and its bytes with gzip. */
export type Parts = (readonly [name: string, bytes: number])[]

/** The parts of each player, on a page with one animation and an empty cache. */
export function playerSizes(workerOf: (build: string) => string, workerFor: (build: string) => string) {
  const dist = new URL('.', import.meta.resolve('bloddie/optimized'))
  const size = (...names: string[]) => names.reduce((sum, name) => sum + gzipSync(readFileSync(new URL(name, dist)), { level: 9 }).length, 0)
  const parts = (page: string[], worker: string, wasm: string): Parts => [['page script', size(...page)], ['worker script', size(worker)], ['engine', wasm === 'engine.wasm' ? size(wasm, 'original.wasm') : size(wasm)]]
  const wasmIn = (folder: string) => readdirSync(new URL(folder, dist)).filter(name => name.endsWith('.wasm')).map(name => name.slice(0, -5))
  const players: Record<string, Parts> = { engine: parts(['index.js', 'element.js'], 'worker.js', 'engine.wasm') }
  for (const build of wasmIn('plugins/compiled/')) for (const suffix of ['', '-sound']) {
    if (build === 'rig') continue
    players[build + suffix] = parts([`plugins/compiled/page${suffix}.js`], `plugins/compiled/${workerOf(build)}${suffix}.js`, `plugins/compiled/${build}.wasm`)
    players[build + '-acts' + suffix] = [...parts([`plugins/compiled/page-acts${suffix}.js`], `plugins/compiled/raster-acts${suffix}.js`, `plugins/compiled/${build}.wasm`), ['state machine', size('plugins/compiled/acts.js', 'plugins/compiled/rig.wasm', 'plugins/compiled/interact.js')]]
  }
  for (const build of wasmIn('plugins/riv/')) for (const suffix of ['', '-sound']) {
    players[build + suffix] = parts([`plugins/riv/page${suffix}.js`], `plugins/${workerFor(build).replace('.js', suffix + '.js')}`, `plugins/riv/${build}.wasm`)
  }
  for (const [build, items] of Object.entries(players)) {
    const riv = /^(acts|reel)-/.test(build)
    if (build.startsWith('acts-')) items.splice(2, 0, ['interaction', size('plugins/compiled/interact.js')])
    if (build.endsWith('-sound')) items.splice(2, 0, ['audio scripts', size('plugins/compiled/sound.js', `plugins/${riv ? 'riv' : 'compiled'}/score.js`)])
  }
  const scripts: Record<string, string[]> = { text: ['fonts.js'], images: ['images.js'], machine: ['machine.js', 'interact.js'], sound: ['sound.js', 'score.js'] }
  const names: Record<keyof typeof moduleUrls, string> = {
    shapes: 'more shapes', fx: 'effects', text: 'text', zip: 'unpacking', warp: 'rare effects', expr: 'expressions',
    images: 'images', sound: 'sound', machine: 'state machine', rare: 'very rare effects',
  }
  const modules = Object.entries(names).map(([file, name]) => [name, size(`${file}.wasm`, ...scripts[file] ?? [])] as const)
  // A preview loads these and the engine of the player that a build would take.
  const preview = parts(['riv.js'], 'riv-worker.js', 'riv.wasm').map(([name, bytes]) => [name === 'engine' ? 'translator' : name, bytes] as const)
  const previewModules = ['text', 'layouts', 'data', 'nested', 'sound', 'watermark'].map(name => [name === 'nested' ? 'nested artboards' : name, size(`riv-${name}.wasm`, ...(name === 'sound' ? ['sound.js', 'riv-score.js'] : []))] as const)
  return { players, modules, preview, previewModules, zip: ZIP, sound: SOUND, rich: FX | WARP | EXPR | RARE }
}
