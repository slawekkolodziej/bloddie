import { readFileSync, readdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { moduleUrls, ZIP } from '../../player/src/worker/modules.ts'

/** Gzip bytes on a page with one animation and an empty cache. */
export function playerSizes(workerOf: (build: string) => string, workerFor: (build: string) => string) {
  const dist = new URL('.', import.meta.resolve('bloddie/optimized'))
  const size = (...names: string[]) => names.reduce((sum, name) => sum + gzipSync(readFileSync(new URL(name, dist)), { level: 9 }).length, 0)
  const sizes: Record<string, number> = {
    css: 0,
    engine: size('index.js', 'element.js', 'worker.js', 'engine.wasm'),
    translator: size('riv.js', 'riv-worker.js', 'riv.wasm'),
  }
  for (const file of readdirSync(new URL('plugins/compiled/', dist)).filter(name => name.endsWith('.wasm'))) {
    const build = file.slice(0, -5)
    sizes[build] = size('plugins/compiled/page.js', `plugins/compiled/${workerOf(build)}.js`, `plugins/compiled/${file}`)
  }
  for (const file of readdirSync(new URL('plugins/riv/', dist)).filter(name => name.endsWith('.wasm'))) {
    const build = file.slice(0, -5)
    sizes[build] = size('plugins/riv/page.js', `plugins/${workerFor(build)}`, `plugins/riv/${file}`)
    sizes[`preview-${build}`] = size(`plugins/riv/${file}`)
  }
  const scripts: Record<string, string[]> = { text: ['fonts.js'], images: ['images.js'], machine: ['machine.js', 'interact.js'], sound: ['sound.js'] }
  const modules = Object.keys(moduleUrls)
    .map(name => size(`${name}.wasm`, ...scripts[name] ?? []))
  const parts = ['text', 'layouts', 'data', 'nested'].map(name => size(`riv-${name}.wasm`))
  return { sizes, modules, parts, zip: ZIP }
}
