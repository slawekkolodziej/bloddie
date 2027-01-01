/**
 * All that the benchmark needs, in `public/bench`: each player as its package brings it, the files, and what Bloddie's build makes of them.
 * The files are from the repositories of the other players, so nobody can say that we have chosen what suits us.
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { markup } from 'bloddie/markup'
import { optimize } from 'bloddie/optimize'
import { filmModuleNames } from '../../core/src/pages.ts'
import { maskOfBuild } from '../../tiny/parts.ts'
import type { Shown } from '../src/scripts/contestants.ts'

/** Same early-fetch snippet that `packages/core/src/early.ts` (`hurry`) emits for `priority` animations. */
const hurry = (urgent: string[], worker: string, name: string) =>
  `if(!self.${name}){${name}={worker:fetch(${JSON.stringify(worker)}).then(r=>r.arrayBuffer())};for(let u of${JSON.stringify(urgent)})${name}[new URL(u,document.baseURI).href]=fetch(u)}`

const here = join(import.meta.dirname, '..'), to = join(here, 'public/bench'), require = createRequire(import.meta.url)
const files = {
  'lottie-css': ['gears', 'cube-loader', 'plane', 'credit-card', 'clock'],
  lottie: ['progress', 'blood-transfusion', 'loading', 'day-to-night', 'karting'],
  'lottie-full': ['radar', 'bell', 'fish', 'penguin', 'frontier'],
  rive: ['truck', 'birb', 'jigsaw', 'apple'],
}

rmSync(to, { recursive: true, force: true })
mkdirSync(join(to, 'files'), { recursive: true })
cpSync(dirname(require.resolve('bloddie')), join(to, 'bloddie'), { recursive: true, filter: (it) => !/\.(d\.ts|whole\.wasm)$|\/plugins\/(?!compiled|riv)/.test(it) })
const packages: Record<string, string[]> = {
  'lottie-web': ['build/player/lottie.min.js', 'build/player/lottie_light.min.js'],
  '@lottiefiles/dotlottie-web': ['dist/index.js', 'dist/dotlottie.worker.js', 'dist/dotlottie-player.simd.wasm', 'dist/dotlottie-player.wasm'],
  '@thorvg/lottie-player': ['dist/sw/lottie-player.esm.js', 'dist/sw/thorvg.wasm'],
  'canvaskit-wasm': ['bin/full/canvaskit.js', 'bin/full/canvaskit.wasm'],
  '@rive-app/canvas': ['rive.js', 'rive.wasm', 'rive_fallback.wasm'],
  '@rive-app/webgl2': ['rive.js', 'rive.wasm', 'rive_fallback.wasm'],
}
for (const [name, some] of Object.entries(packages)) for (const file of some) cpSync(join(here, 'node_modules', name, file), join(to, 'npm', name, basename(file)))

const shown: Shown = { 'lottie-css': [], lottie: [], 'lottie-full': [], rive: [] }
async function buildVariant(bytes: Uint8Array, attributes: Record<string, string | boolean>) {
  const it = await optimize(bytes, {
    attributes, seconds: 80,
    put: (name, data) => (writeFileSync(join(to, 'files', basename(name)), data), `/bench/files/${basename(name)}`),
  })
  if (it.problem) console.warn(it.problem)
  const tag = markup(it, attributes)
  // Single-animation pages (`first/`) use pure CSS with zero scripts where CSS fits, or the ONE unified player (`engine.wasm` + only needed modules) with `priority` early fetches.
  const build = /\.([a-z-]+)\.bin(?:[?#]|$)/.exec(it.src ?? '')?.[1]
  let head = ''
  const firstTag = it.player === 'css' ? tag : tag.replace('<bloddie-player ', '<bloddie-player priority ').replaceAll('"/bench/files/', '"../files/')
  if (build && (it.player === 'compiled' || it.player === 'program')) {
    const mask = maskOfBuild(build)
    const mods = filmModuleNames(mask).map((mod) => `../bloddie/${mod}`)
    const firstSrc = it.src.startsWith('data:') ? '' : it.src.replace('/bench/files/', '../files/')
    const urgent = ['../bloddie/engine.wasm', ...mods, ...(firstSrc ? [firstSrc] : [])]
    const early = hurry(urgent, '../bloddie/worker.js', 'bloddieEarly')
    const preloadReel = it.player === 'program' ? '<link rel="modulepreload" href="../bloddie/reel.js">' : ''
    head = `<script>${early}</script><link rel="modulepreload" href="../bloddie/index.js">${preloadReel}<script type="module" src="../bloddie/optimized.js"></script>`
  }
  return { it, build, tag, head, firstTag }
}

for (const [format, names] of Object.entries(files) as [keyof typeof files, string[]][]) for (const name of names) {
  const file = `${name}.${format === 'rive' ? 'riv' : 'json'}`, bytes = readFileSync(join(here, 'benchmark/files', file))
  writeFileSync(join(to, 'files', file), bytes)
  const attributes = { autoplay: true, loop: format !== 'rive', 'adaptive-resolution': 'false', 'reduced-motion': 'ignore' }
  const main = await buildVariant(bytes, attributes)
  const player = format === 'lottie-css' ? await buildVariant(bytes, { ...attributes, render: 'raster' }) : undefined
  shown[format].push({
    name, file: `/bench/files/${file}`, tag: main.tag, head: main.head, firstTag: main.firstTag,
    ...(player && { playerTag: player.tag, playerHead: player.head, playerFirstTag: player.firstTag }),
  })
  console.log(file, main.it.player, main.build ?? '', gzipSync(bytes).length, 'bytes, built', main.it.player === 'css' ? main.tag.length : main.it.src.length)
}
cpSync(join(here, 'benchmark/LICENSES.txt'), join(to, 'LICENSES.txt'))
writeFileSync(join(to, 'files.json'), JSON.stringify(shown))
