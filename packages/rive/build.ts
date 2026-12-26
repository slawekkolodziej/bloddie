/**
 * Builds the players for .riv files into dist/, and says how large they are. The page's part and the worker for compiled files
 * are those of packages/tiny as they are. Files with state machines have others, made of the player's own sources with some files in the place of others,
 * and so does `live`, which takes .riv files.
 */
import { execFile } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { build, type BuildOptions, type Plugin } from 'esbuild'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const tiny = here('../core/dist/compiled/')
const rich = ['PIXELS', 'LINES', 'RAMPS', 'LAYERS', 'BACKDROP']
const SHAPES: Record<string, string[]> = { shapes: ['PIXELS'], lines: ['PIXELS', 'LINES'], drawings: rich, all: [...rich, 'FX'] }
const BUILDS: Record<string, string[]> = {}
for (const [name, parts] of Object.entries(SHAPES)) {
  BUILDS[`reel-${name}`] = parts
  // With state machines.
  BUILDS[`acts-${name}`] = ['acts', ...parts]
}
// Where the browser draws, on a 2D canvas.
BUILDS['reel-sheet'] = ['sheet']
BUILDS['acts-sheet'] = ['sheet', 'acts']
for (const name of ['drawings', 'all']) BUILDS[`live-${name}`] = ['live', 'acts', ...SHAPES[name]!]

const player = here('../player/src')
const common = {
  absWorkingDir: here('.'), bundle: true, format: 'esm', target: 'es2022', minify: true, outdir: here('dist'), logLevel: 'warning',
  // What needs a page that can do more is in there: of all that, only state machines are left.
  define: { 'import.meta.url': '""', ENGINE: 'true', 'globalThis.customElements': 'undefined', customElements: 'undefined' },
} satisfies BuildOptions
/** Puts files in the place of others of the player, by name; `''` for an empty one. */
const replace = (files: Record<string, string>): Plugin => ({
  name: 'replace',
  setup: (b) => {
    b.onResolve({ filter: /\.[jt]s$/ }, ({ importer, path }) => {
      const file = files[basename(path)]
      if (file === undefined || !importer.startsWith(player)) return undefined
      return file ? { path: here(file) } : { path, namespace: 'nothing' }
    })
    b.onLoad({ filter: /.*/, namespace: 'nothing' }, () => ({ contents: '' }))
  },
})

mkdirSync(here('dist'), { recursive: true })
for (const name of ['page.js', 'raster.js']) copyFileSync(tiny + name, here(`dist/${name}`))
const worker = (name: string, engine: string, animation = 'src/animation.ts') => build({
  ...common, entryPoints: { [name]: `${player}/worker/main.ts` },
  plugins: [replace({ 'engine.ts': `src/${engine}`, 'load.ts': 'src/load.ts', 'animation.ts': animation })],
})
await Promise.all([
  worker('acts', 'acting.ts'),
  worker('live', 'engine.ts'),
  worker('canvas', 'canvas.ts', '../tiny/src/painter.ts'),
  build({
    ...common, entryPoints: { 'page-acts': '../tiny/src/page.ts' }, alias: { 'bloddie/element': `${player}/element.ts` },
    plugins: [replace({ 'index.js': '../player/src/index.ts', 'interact.js': '../player/src/interact.ts', 'download.ts': '../tiny/src/download.ts', 'sound.js': '', 'svg.js': '' })],
  }),
])
if (!process.argv.includes('--js')) await Promise.all(Object.entries(BUILDS).map(([name, parts]) => promisify(execFile)(here('../../scripts/build-reel-wasm.sh'), [here(`dist/${name}.wasm`), ...parts])))
for (const name of ['page.js', 'raster.js', 'page-acts.js', 'acts.js', 'live.js', 'canvas.js', ...Object.keys(BUILDS).map((name) => `${name}.wasm`)]) {
  const data = readFileSync(here(`dist/${name}`))
  console.log(`${name.padEnd(20)} ${data.length} bytes, ${gzipSync(data, { level: 9 }).length} gzip, ${brotliCompressSync(data).length} brotli`)
}
