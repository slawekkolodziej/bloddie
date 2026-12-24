/** Bundles the package into dist/ and fails when a part outgrows its budget. */
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { build, type BuildOptions } from 'esbuild'

const dist = new URL('./dist/', import.meta.url)
const root = fileURLToPath(new URL('.', import.meta.url))

/** The player for pages with compiled animations; see src/flags.d.ts. It belongs to the build tools. */
const runtime = new URL('../vite/dist/runtime/', import.meta.url)

// The wasm files belong to `pnpm build:wasm`; everything else is made here.
if (existsSync(dist)) {
  for (const name of readdirSync(dist)) if (!name.endsWith('.wasm')) rmSync(new URL(name, dist), { recursive: true })
}
rmSync(runtime, { recursive: true, force: true })

async function bundle(outdir: URL, compiled: boolean) {
  const common: BuildOptions = {
    absWorkingDir: root,
    bundle: true,
    format: 'esm',
    target: 'es2022',
    minify: true,
    outdir: fileURLToPath(outdir),
    logLevel: 'warning',
    define: { COMPILED: `${compiled}` },
  }
  await Promise.all([
    // The entries stay separate files that import each other, so nothing is shipped twice.
    build({ ...common, entryPoints: ['src/index.ts'] }),
    build({ ...common, entryPoints: ['src/element.ts'], external: ['./index.js'] }),
    build({ ...common, entryPoints: { worker: 'src/worker/main.ts' } }),
    // The worker loads these for files with text that needs the browser's fonts, and with images.
    build({ ...common, entryPoints: { fonts: 'src/worker/fonts.ts', images: 'src/worker/images.ts' } }),
  ])
  // Minifying removes the comments that keep bundlers from resolving these imports themselves.
  const worker = new URL('worker.js', outdir)
  writeFileSync(worker, readFileSync(worker, 'utf8').replace(/\bimport\((?!\.)/g, 'import(/*webpackIgnore:true*//*@vite-ignore*/'))
}
await Promise.all([bundle(dist, false), bundle(runtime, true)])
for (const name of readdirSync(dist)) if (name.endsWith('.wasm') && name !== 'engine.whole.wasm') copyFileSync(new URL(name, dist), new URL(name, runtime))

const types = spawnSync('node_modules/.bin/tsc', ['-p', 'tsconfig.build.json'], { cwd: root, stdio: 'inherit' })
if (types.error) throw types.error
if (types.status) process.exit(types.status)
// The compiler leaves the .ts of imports alone in declarations, which not every version can follow.
for (const name of readdirSync(dist).filter((name) => name.endsWith('.d.ts'))) {
  const file = new URL(name, dist)
  writeFileSync(file, readFileSync(file, 'utf8').replace(/(from '\.\/[\w-]+)\.ts'/g, "$1.js'"))
}

const budgets: Record<string, number> = { 'index.js': 3, 'element.js': 1.5, 'worker.js': 6.4, 'fonts.js': 2.25, 'images.js': 1.5 }
// The wasm files have theirs in the list of modules.
const modules = readFileSync(new URL('../../scripts/modules.txt', import.meta.url), 'utf8')
for (const [, name, limit] of modules.matchAll(/^(\w+) +([\d.]+) /gm)) budgets[name === 'core' ? 'lean.wasm' : `${name}.wasm`] = Number(limit)
// The usual core has the parser in it.
budgets['engine.wasm'] = budgets['lean.wasm']! + budgets['parse.wasm']!
budgets['runtime/index.js'] = 3.1
budgets['runtime/element.js'] = 1.9
budgets['runtime/worker.js'] = 6.6
budgets['worker.js'] = 6.15
let over = false
for (const [name, limit] of Object.entries(budgets)) {
  const file = name.startsWith('runtime/') ? new URL('../vite/dist/' + name, import.meta.url) : new URL(name, dist)
  if (!existsSync(file)) {
    console.log(`${name.padEnd(12)} missing; run pnpm build:wasm`)
    continue
  }
  const data = readFileSync(file)
  const size = gzipSync(data, { level: 9 }).length / 1024
  const brotli = (brotliCompressSync(data).length / 1024).toFixed(2).padStart(7)
  const verdict = size > limit ? 'OVER BUDGET' : 'ok'
  over ||= size > limit
  console.log(`${name.padEnd(18)} ${size.toFixed(2).padStart(7)} KB gzip of ${limit}, ${brotli} KB brotli ${verdict}`)
}
if (over) process.exit(1)
