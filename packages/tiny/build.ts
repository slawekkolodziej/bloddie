/** Builds the player into dist/, or what is given, and says how large it is. `--js` leaves out the rasterizer. */
import { execFile } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { build, type BuildOptions } from 'esbuild'
import { BUILDS } from './parts.ts'

const args = process.argv.slice(2)
const outdir = args.find((arg) => !arg.startsWith('--')) ?? 'dist'
const here = fileURLToPath(new URL('.', import.meta.url))
const names = ['draw', 'raster', 'worker', 'index', 'worker.raster'].map((name) => `${name}.js`)
const all = {
  absWorkingDir: here,
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  outdir,
  logLevel: 'warning',
  external: ['./worker.js'],
} satisfies BuildOptions
await build({ ...all, entryPoints: ['draw', 'raster', 'worker', 'index'].map((name) => `src/${name}.ts`) })
// The same worker with the other way to draw.
await build({
  ...all,
  entryPoints: { 'worker.raster': 'src/worker.ts' },
  plugins: [{ name: 'raster', setup: (b) => b.onResolve({ filter: /draw\.ts$/ }, () => ({ path: resolve(here, 'src/raster.ts') })) }],
})
if (!args.includes('--js')) {
  mkdirSync(resolve(here, outdir), { recursive: true })
  await Promise.all(
    Object.entries(BUILDS).map(([name, parts]) => promisify(execFile)(resolve(here, '../../scripts/build-tiny-wasm.sh'), [resolve(here, outdir, `tiny.${name}.wasm`), ...parts])),
  )
  names.push(...Object.keys(BUILDS).map((name) => `tiny.${name}.wasm`))
}
for (const name of names) {
  const data = readFileSync(resolve(here, outdir, name))
  console.log(`${name.padEnd(18)} ${data.length} bytes, ${gzipSync(data, { level: 9 }).length} gzip, ${brotliCompressSync(data).length} brotli`)
}
