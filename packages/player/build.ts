/** Bundles the package into dist/ and fails when a part outgrows its budget. */
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { build, type BuildOptions } from 'esbuild'

const dist = new URL('./dist/', import.meta.url)
process.chdir(new URL('.', import.meta.url).pathname)

// engine.raw.wasm belongs to `pnpm build:wasm`; everything else is made here.
if (existsSync(dist)) {
  for (const name of readdirSync(dist)) if (!name.endsWith('.wasm')) rmSync(new URL(name, dist), { recursive: true })
}

function run(command: string, ...args: string[]) {
  const { status, error } = spawnSync(command, args, { stdio: 'inherit' })
  if (error) throw error
  if (status) process.exit(status)
}

const common: BuildOptions = {
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  outdir: 'dist',
  logLevel: 'warning',
}
await Promise.all([
  // The entries stay separate files that import each other, so nothing is shipped twice.
  build({ ...common, entryPoints: ['src/index.ts'], external: ['./fallback.js'] }),
  build({ ...common, entryPoints: ['src/fallback.ts'] }),
  build({ ...common, entryPoints: ['src/element.ts'], external: ['./index.js'] }),
  build({ ...common, entryPoints: { worker: 'src/worker/main.ts' } }),
])

run('node_modules/.bin/tsc', '-p', 'tsconfig.build.json')

const raw = new URL('engine.raw.wasm', dist)
if (existsSync(raw)) {
  // Blood's own optimizer ran already; this pass is for size, mostly duplicate and dead code.
  const flags = ['-Oz', '--converge', '--strip-debug', '--strip-producers', '--enable-simd', '--enable-bulk-memory']
  const more = ['--enable-sign-ext', '--enable-mutable-globals', '--enable-nontrapping-float-to-int', '--enable-multivalue']
  run('wasm-opt', ...flags, ...more, 'dist/engine.raw.wasm', '-o', 'dist/engine.wasm')
}

const budgets: Record<string, number> = { 'index.js': 3, 'element.js': 1.5, 'worker.js': 6, 'engine.wasm': 110 }
let over = false
for (const [name, limit] of Object.entries(budgets)) {
  const file = new URL(name, dist)
  if (!existsSync(file)) {
    console.log(`${name.padEnd(12)} missing; run pnpm build:wasm`)
    continue
  }
  const size = gzipSync(readFileSync(file), { level: 9 }).length / 1024
  const verdict = size > limit ? 'OVER BUDGET' : 'ok'
  over ||= size > limit
  console.log(`${name.padEnd(12)} ${size.toFixed(2).padStart(7)} KB gzip of ${limit} ${verdict}`)
}
if (over) process.exit(1)
