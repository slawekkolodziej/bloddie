/** Bundles the package into dist/ and fails when a part outgrows its budget. */
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { build, type BuildOptions } from 'esbuild'
import { shrink } from './shrink.ts'

const dist = new URL('./dist/', import.meta.url)
const root = fileURLToPath(new URL('.', import.meta.url))

// The wasm files belong to `pnpm build:wasm`; everything else is made here.
if (existsSync(dist)) {
  for (const name of readdirSync(dist)) if (!name.endsWith('.wasm')) rmSync(new URL(name, dist), { recursive: true })
}

const common: BuildOptions = {
  absWorkingDir: root,
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  outdir: 'dist',
  logLevel: 'warning',
  define: { ENGINE: 'true', ACTS: 'true', MAIN: 'true', PROGRAMS: 'false' },
}
await Promise.all([
  // The entries stay separate files that import each other, so nothing is shipped twice.
  build({ ...common, entryPoints: ['src/index.ts'], external: ['./svg.js', './interact.js', './sound.js'] }),
  // The page loads these once an animation has an SVG in it, a state machine that listens, or should be heard.
  build({ ...common, entryPoints: ['src/svg.ts', 'src/interact.ts', 'src/sound.ts'] }),
  build({ ...common, entryPoints: ['src/element.ts'], external: ['./index.js'] }),
  build({ ...common, entryPoints: { film: 'src/worker/film.ts', acts: '../tiny/src/acts.ts' }, define: { ...common.define, ENGINE: 'false' } }),
  build({ ...common, entryPoints: { worker: 'src/worker/main.ts' } }),
  // The worker loads these for files with text that needs the browser's fonts, with images, with a state machine, and with sounds.
  build({ ...common, entryPoints: { fonts: 'src/worker/fonts.ts', images: 'src/worker/images.ts', machine: 'src/worker/machine.ts', score: 'src/worker/score.ts' } }),
])

for (const name of ['index.js', 'machine.js']) await shrink(new URL(name, dist))

// Minifying removes the comments that keep bundlers from resolving these imports themselves.
const worker = new URL('worker.js', dist)
writeFileSync(worker, readFileSync(worker, 'utf8').replace(/\bimport\((?!\.)/g, 'import(/*webpackIgnore:true*//*@vite-ignore*/'))

// Vite makes a data: URL of files under 4096 bytes. All pages would download these with the worker then, and many
// policies forbid scripts from such URLs. Packed, a long comment takes 20 bytes.
for (const name of ['fonts.js', 'images.js', 'machine.js', 'score.js', 'film.js', 'acts.js']) {
  const file = new URL(name, dist)
  const code = readFileSync(file, 'utf8')
  const missing = 4096 - Buffer.byteLength(code)
  if (missing > 0) writeFileSync(file, `${code}/*${' '.repeat(missing)}*/`)
}

const types = spawnSync('node_modules/.bin/tsrs', ['-p', 'tsconfig.build.json'], { cwd: root, stdio: 'inherit' })
if (types.error) throw types.error
if (types.status) process.exit(types.status)
// The compiler leaves the .ts of imports alone in declarations, which not every version can follow.
for (const name of readdirSync(dist).filter((name) => name.endsWith('.d.ts'))) {
  const file = new URL(name, dist)
  writeFileSync(file, readFileSync(file, 'utf8').replace(/(from '\.\/[\w-]+)\.ts'/g, "$1.js'"))
}

const budgets: Record<string, number> = { 'index.js': 3.2, 'element.js': 1.6, 'svg.js': 0.5, 'interact.js': 0.75, 'sound.js': 3.35, 'worker.js': 9.2, 'fonts.js': 2.25, 'images.js': 1.9, 'machine.js': 2.55, 'score.js': 2.4, 'film.js': 4, 'acts.js': 1 }
// The wasm files have theirs in the list of modules.
const modules = readFileSync(new URL('../../scripts/modules.txt', import.meta.url), 'utf8')
for (const [, name, limit] of modules.matchAll(/^(\w+) +([\d.]+) /gm)) budgets[name === 'core' ? 'engine.wasm' : `${name}.wasm`] = Number(limit)
for (const [, name, limit] of readFileSync(new URL('../../scripts/linked.txt', import.meta.url), 'utf8').matchAll(/^(\w+) +([\d.]+) /gm)) budgets[`${name}.wasm`] = Number(limit)
let over = false
for (const [name, limit] of Object.entries(budgets)) {
  const file = new URL(name, dist)
  if (!existsSync(file)) {
    console.log(`${name.padEnd(12)} missing; run pnpm build:wasm`)
    continue
  }
  const data = readFileSync(file)
  const size = gzipSync(data, { level: 9 }).length / 1024
  const brotli = (brotliCompressSync(data).length / 1024).toFixed(2).padStart(7)
  const verdict = size > limit ? 'OVER BUDGET' : 'ok'
  over ||= size > limit
  console.log(`${name.padEnd(12)} ${size.toFixed(2).padStart(7)} KB gzip of ${limit}, ${brotli} KB brotli ${verdict}`)
}
if (over) process.exit(1)
