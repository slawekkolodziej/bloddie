/** Bundles the package into dist/ and fails when a part outgrows its budget. */
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { build, type BuildOptions } from 'esbuild'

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
}
await Promise.all([
  // The entries stay separate files that import each other, so nothing is shipped twice.
  build({ ...common, entryPoints: ['src/index.ts'], external: ['./fallback.js'] }),
  build({ ...common, entryPoints: ['src/fallback.ts'] }),
  build({ ...common, entryPoints: ['src/element.ts'], external: ['./index.js'] }),
  build({ ...common, entryPoints: { worker: 'src/worker/main.ts' }, external: ['./fonts.js'] }),
  // The worker loads it when a file needs the browser's fonts.
  build({ ...common, entryPoints: { fonts: 'src/worker/fonts.ts' } }),
])

const types = spawnSync('node_modules/.bin/tsc', ['-p', 'tsconfig.build.json'], { cwd: root, stdio: 'inherit' })
if (types.error) throw types.error
if (types.status) process.exit(types.status)
// The compiler leaves the .ts of imports alone in declarations, which not every version can follow.
for (const name of readdirSync(dist).filter((name) => name.endsWith('.d.ts'))) {
  const file = new URL(name, dist)
  writeFileSync(file, readFileSync(file, 'utf8').replace(/(from '\.\/[\w-]+)\.ts'/g, "$1.js'"))
}

const budgets: Record<string, number> = { 'index.js': 3, 'element.js': 1.5, 'worker.js': 6, 'fonts.js': 2, 'engine.wasm': 110 }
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
