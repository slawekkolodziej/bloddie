/**
 * Builds the players for .riv files into dist/, and says how large they are. The page's part and the worker for compiled files
 * are those of packages/tiny as they are; `live` has a worker of its own, in which one file is another.
 */
import { execFile } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { build } from 'esbuild'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const tiny = here('../core/dist/compiled/')
const rich = ['PIXELS', 'LINES', 'RAMPS', 'LAYERS', 'BACKDROP']
const BUILDS: Record<string, string[]> = {
  'reel-shapes': ['PIXELS'],
  'reel-lines': ['PIXELS', 'LINES'],
  'reel-drawings': rich,
  'reel-all': [...rich, 'FX'],
  'live-drawings': ['live', ...rich],
  'live-all': ['live', ...rich, 'FX'],
}

mkdirSync(here('dist'), { recursive: true })
for (const name of ['page.js', 'raster.js']) copyFileSync(tiny + name, here(`dist/${name}`))
await build({
  absWorkingDir: here('.'), bundle: true, format: 'esm', target: 'es2022', minify: true, outdir: here('dist'), logLevel: 'warning',
  define: { 'import.meta.url': '""', ENGINE: 'false' },
  entryPoints: { live: here('../player/src/worker/main.ts') },
  plugins: [{
    name: 'replace',
    setup: (b) => b.onResolve({ filter: /\.ts$/ }, ({ importer, path }) => {
      if (importer.startsWith(here('../player/src'))) {
        if (basename(path) === 'engine.ts') return { path: here('src/engine.ts') }
        if (basename(path) === 'load.ts') return { path: here('../tiny/src/load.ts') }
      }
      return undefined
    }),
  }],
})
if (!process.argv.includes('--js')) await Promise.all(Object.entries(BUILDS).map(([name, parts]) => promisify(execFile)(here('../../scripts/build-reel-wasm.sh'), [here(`dist/${name}.wasm`), ...parts])))
for (const name of ['page.js', 'raster.js', 'live.js', ...Object.keys(BUILDS).map((name) => `${name}.wasm`)]) {
  const data = readFileSync(here(`dist/${name}`))
  console.log(`${name.padEnd(20)} ${data.length} bytes, ${gzipSync(data, { level: 9 }).length} gzip, ${brotliCompressSync(data).length} brotli`)
}
