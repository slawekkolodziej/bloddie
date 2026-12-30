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
import { workerFor } from '../../core/src/program.ts'
import { plain, workerOf } from '../../tiny/parts.ts'
import type { Shown } from '../src/scripts/contestants.ts'

/** Same early-fetch snippet that `packages/core/src/early.ts` (`hurry`) emits for `priority` animations. */
const hurry = (urgent: string[], worker: string, name: string) =>
  `if(!self.${name}){${name}={worker:fetch(${JSON.stringify(worker)}).then(r=>r.arrayBuffer())};for(let u of${JSON.stringify(urgent)})${name}[new URL(u,document.baseURI).href]=fetch(u)}`

const here = join(import.meta.dirname, '..'), to = join(here, 'public/bench'), require = createRequire(import.meta.url)
const files = {
  lottie: ['day-to-night', 'karting', 'radar', 'loading', 'progress'],
  rive: ['truck', 'birb', 'jigsaw', 'apple'],
}

rmSync(to, { recursive: true, force: true })
mkdirSync(join(to, 'files'), { recursive: true })
cpSync(dirname(require.resolve('bloddie')), join(to, 'bloddie'), { recursive: true, filter: (it) => !/\.(d\.ts|whole\.wasm)$|\/plugins\/(?!compiled|riv|levels)/.test(it) })
const packages: Record<string, string[]> = {
  'lottie-web': ['build/player/lottie.min.js', 'build/player/lottie_light.min.js'],
  '@lottiefiles/dotlottie-web': ['dist/index.js', 'dist/dotlottie.worker.js', 'dist/dotlottie-player.simd.wasm', 'dist/dotlottie-player.wasm'],
  '@thorvg/lottie-player': ['dist/sw/lottie-player.esm.js', 'dist/sw/thorvg.wasm'],
  'canvaskit-wasm': ['bin/full/canvaskit.js', 'bin/full/canvaskit.wasm'],
  '@rive-app/canvas': ['rive.js', 'rive.wasm', 'rive_fallback.wasm'],
  '@rive-app/webgl2': ['rive.js', 'rive.wasm', 'rive_fallback.wasm'],
}
for (const [name, some] of Object.entries(packages)) for (const file of some) cpSync(join(here, 'node_modules', name, file), join(to, 'npm', name, basename(file)))

const shown: Shown = { lottie: [], rive: [] }
for (const [format, names] of Object.entries(files) as [keyof typeof files, string[]][]) for (const name of names) {
  const file = `${name}.${format === 'rive' ? 'riv' : 'json'}`, bytes = readFileSync(join(here, 'benchmark/files', file))
  writeFileSync(join(to, 'files', file), bytes)
  const attributes = { autoplay: true, loop: format === 'lottie', 'adaptive-resolution': 'false', 'reduced-motion': 'ignore' }
  const it = await optimize(bytes, {
    attributes, seconds: 80,
    put: (name, data) => (writeFileSync(join(to, 'files', basename(name)), data), `/bench/files/${basename(name)}`),
  })
  if (it.problem) console.warn(file, it.problem)
  // It needs no player then, and nobody can count its frames.
  if (it.player === 'css') throw new Error(`${file} becomes CSS`)
  const tag = markup(it, attributes)
  // Single-animation pages (`first/`) use the exact output of the build plugin: page.js, tailored worker, finished wasm and `priority` early fetches.
  const build = /.*\.([a-z-]+)\.bin(?:[?#]|$)/.exec(it.src)?.[1]
  let head = ''
  let firstTag = tag.replace('<bloddie-player ', '<bloddie-player priority ').replaceAll('"/bench/files/', '"../files/')
  if (build && (it.player === 'compiled' || it.player === 'program')) {
    const riv = it.player === 'program'
    const page = `../bloddie/plugins/${riv ? 'riv/page.js' : 'compiled/page.js'}`
    const worker = `../bloddie/plugins/${riv ? workerFor(build) : `compiled/${workerOf(build)}.js`}`
    const wasm = `../bloddie/plugins/${riv ? `riv/${build}.wasm` : `compiled/${plain(build)}.wasm`}`
    const wasmAttr = riv ? `${wasm}#../bloddie/plugins/compiled/interact.js` : wasm
    let firstSrc = it.src.replace('/bench/files/', '../files/')
    if (riv) {
      if (firstSrc.startsWith('data:application/octet-stream')) {
        firstTag = firstTag.replace('data:application/octet-stream', 'data:application/x-rivb')
        firstSrc = ''
      } else {
        const rivb = basename(it.src).replace(/\.bin$/, '.rivb')
        cpSync(join(to, 'files', basename(it.src)), join(to, 'files', rivb))
        firstTag = firstTag.replace(basename(it.src), rivb)
        firstSrc = `../files/${rivb}`
      }
    } else if (firstSrc.startsWith('data:')) {
      firstSrc = ''
    }
    const urgent = [wasm, ...(firstSrc ? [firstSrc] : [])]
    const early = hurry(urgent, worker, riv ? 'bloddieEarlyRiv' : 'bloddieEarly')
    head = `<script>${early}</script><script type="module" src="${page}" ${riv ? 'data-bloddie-riv' : 'data-bloddie'} data-worker-url="${worker}" data-wasm-url="${wasmAttr}"></script>`
  }
  shown[format].push({ name, file: `/bench/files/${file}`, tag, head, firstTag })
  console.log(file, it.player, gzipSync(bytes).length, 'bytes, built', it.src.length)
}
cpSync(join(here, 'benchmark/LICENSES.txt'), join(to, 'LICENSES.txt'))
writeFileSync(join(to, 'files.json'), JSON.stringify(shown))
