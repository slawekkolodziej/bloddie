/** Bundles the player into dist/ and says how large it is. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { build, type BuildOptions } from 'esbuild'

const outdir = process.argv[2] ?? 'dist'
const here = fileURLToPath(new URL('.', import.meta.url))
const names = ['draw', 'raster', 'worker', 'index', 'worker.raster']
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
for (const name of names) {
  const data = readFileSync(resolve(here, outdir, `${name}.js`))
  console.log(`${name}.js  ${data.length} bytes, ${gzipSync(data, { level: 9 }).length} gzip, ${brotliCompressSync(data).length} brotli`)
}
