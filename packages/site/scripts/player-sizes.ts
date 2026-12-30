import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { filmModuleNames } from '../../core/src/pages.ts'
import { EXPR, FX, moduleUrls, RARE, SOUND, WARP, ZIP } from '../../player/src/worker/modules.ts'
import { CORE, SHAPES, SHEET } from '../../rive/parts.ts'
import { BUILDS, maskOfBuild } from '../../tiny/parts.ts'

/** What the browser loads, in words for the page, and its bytes with gzip. */
export type Parts = (readonly [name: string, bytes: number])[]

/** The parts of the unified player and each module combination, on a page with one animation and an empty cache. */
export function playerSizes(workerOf: (build: string) => string, workerFor: (build: string) => string) {
  const dist = new URL('.', import.meta.resolve('bloddie/optimized'))
  const size = (...names: string[]) => names.reduce((sum, name) => sum + gzipSync(readFileSync(new URL(name, dist)), { level: 9 }).length, 0)
  const parts = (page: string[], worker: string, wasms: string[]): Parts => [['page script', size(...page)], ['worker script', size(worker)], ['engine', size(...wasms)]]
  const players: Record<string, Parts> = { engine: parts(['index.js', 'element.js'], 'worker.js', ['engine.wasm', 'original.wasm']) }

  const unified = (build: string, sound: boolean, lottieActs = false): Parts => {
    const riv = /^(acts|reel)-/.test(build)
    const mask = maskOfBuild(build)
    const wasms = ['engine.wasm', ...filmModuleNames(mask)]
    const needsFilm = !riv && (lottieActs || !!(mask & (64 | 128 | 256)))
    const items: Parts = [
      ['page script', size('index.js', 'element.js')],
      ['worker script', size('worker.js', ...(riv ? ['reel.js'] : needsFilm ? ['film.js'] : []))],
      ['engine', size(...wasms)],
    ]
    if (build.startsWith('acts-')) items.splice(2, 0, ['interaction', size('interact.js')])
    if (sound) items.splice(2, 0, ['audio scripts', size('sound.js', 'score.js')])
    if (lottieActs) items.push(['state machine', size('acts.js', 'machine.js', 'machine.wasm', 'zip.wasm', 'interact.js')])
    return items
  }

  for (const build of Object.keys(BUILDS)) for (const suffix of ['', '-sound']) {
    if (build === 'clock') {
      players[build + suffix] = parts([`plugins/compiled/page${suffix}.js`], `plugins/compiled/${workerOf(build)}${suffix}.js`, ['plugins/compiled/clock.wasm'])
      if (suffix) players[build + suffix]!.splice(2, 0, ['audio scripts', size('plugins/compiled/sound.js', 'plugins/compiled/score.js')])
      continue
    }
    players[build + suffix] = unified(build, !!suffix)
    players[build + '-acts' + suffix] = unified(build, !!suffix, true)
  }

  for (const kind of ['reel', 'acts']) {
    for (const shape of Object.keys(SHAPES)) {
      const variants = [`${kind}-${shape}`, ...(CORE[shape] ? [`${kind}-${shape}-core`] : []), ...(kind === 'acts' ? [`${kind}-${shape}-mark`] : [])]
      for (const build of variants) for (const suffix of ['', '-sound']) players[build + suffix] = unified(build, !!suffix)
    }
    const sheet = `${kind}-${SHEET}`
    for (const suffix of ['', '-sound']) {
      players[sheet + suffix] = parts([`plugins/riv/page${suffix}.js`], `plugins/${workerFor(sheet).replace('.js', suffix + '.js')}`, [`plugins/riv/${sheet}.wasm`])
      if (kind === 'acts') players[sheet + suffix]!.splice(2, 0, ['interaction', size('plugins/compiled/interact.js')])
      if (suffix) players[sheet + suffix]!.splice(2, 0, ['audio scripts', size('plugins/compiled/sound.js', 'plugins/riv/score.js')])
    }
  }

  const scripts: Record<string, string[]> = { text: ['fonts.js'], images: ['images.js'], machine: ['machine.js', 'interact.js'], sound: ['sound.js', 'score.js'] }
  const names: Record<keyof typeof moduleUrls, string> = {
    shapes: 'more shapes', fx: 'effects', text: 'text', zip: 'unpacking', warp: 'rare effects', expr: 'expressions',
    images: 'images', sound: 'sound', machine: 'state machine', rare: 'very rare effects',
  }
  const modules = Object.entries(names).map(([file, name]) => [name, size(`${file}.wasm`, ...scripts[file] ?? [])] as const)
  const preview = parts(['riv.js'], 'riv-worker.js', ['riv.wasm']).map(([name, bytes]) => [name === 'engine' ? 'translator' : name, bytes] as const)
  const previewModules = ['text', 'layouts', 'data', 'nested', 'sound', 'watermark'].map(name => [name === 'nested' ? 'nested artboards' : name, size(`riv-${name}.wasm`, ...(name === 'sound' ? ['sound.js', 'riv-score.js'] : []))] as const)
  return { players, modules, preview, previewModules, zip: ZIP, sound: SOUND, rich: FX | WARP | EXPR | RARE }
}
