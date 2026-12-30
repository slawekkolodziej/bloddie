/**
 * Builds the browser-canvas (`render="canvas"`), controlled-CSS (`css.js`), and unified `bloddie/optimized` scripts.
 * Raster animations use the single unified player (`engine.wasm` + wasm-split modules) directly.
 * `--js` leaves out `clock.wasm`.
 */
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { build, type BuildOptions, type Plugin } from 'esbuild'
import { separate, shrink } from '../player/shrink.ts'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const outdir = here('../core/dist/compiled')
const player = here('../player/src')

rmSync(here('../core/dist/levels'), { recursive: true, force: true })
if (existsSync(outdir)) {
  for (const name of ['shapes', 'images', 'lines', 'drawings', 'pictures', 'all', 'lines-slots', 'all-slots', 'rig']) {
    rmSync(resolve(outdir, `${name}.wasm`), { force: true })
  }
  for (const name of ['raster', 'raster-images', 'raster-slots', 'raster-images-slots', 'raster-acts', 'acts', 'page-acts', 'films-acts']) {
    for (const suffix of ['', '-sound', '.test']) rmSync(resolve(outdir, `${name}${suffix}.js`), { force: true })
  }
}

/** Browser-canvas workers for explicit `render="canvas"`. */
const WORKERS = ['canvas', 'canvas-images', 'canvas-slots', 'canvas-images-slots']

const common = {
  absWorkingDir: here('.'),
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  outdir,
  logLevel: 'warning',
  // The plugin says where the files are. Bundlers must not look for those of the live player.
  define: { 'import.meta.url': '""', FINISHED: 'true', ENGINE: 'false', ACTS: 'false', MAIN: 'false', PROGRAMS: 'false', COMPILED_SOUND: 'false' },
} satisfies BuildOptions

/** The player's own worker, with some of its files replaced by those here. */
const replace = (files: Record<string, string>): Plugin => ({
  name: 'replace',
  setup: (build) =>
    build.onResolve({ filter: /\.ts$/ }, ({ importer, path }) => {
      const name = files[basename(path)]
      return name && !importer.endsWith('/score.ts') && !importer.endsWith('/engine.ts') && (importer.startsWith(player) || importer === here('test/draw.ts')) ? { path: here(`src/${name}`) } : undefined
    }),
})

const worker = (name: string, sound = false) => {
  const more = name.includes('images') ? '-images' : ''
  const files = { 'engine.ts': `${name}.ts`, 'load.ts': `load${more}.ts`, 'animation.ts': `painter${more}.ts` }
  const entryPoints = sound ? { [`${name}-sound`]: `${player}/worker/main.ts` } : { [name]: `${player}/worker/main.ts`, [`${name}.test`]: 'test/draw.ts' }
  return build({ ...common, define: { ...common.define, COMPILED_SOUND: String(sound) }, entryPoints, plugins: [replace(files)] })
}

const pages = (define: Record<string, string>, suffix = ''): BuildOptions => ({
  ...common,
  entryPoints: { [`page${suffix}`]: 'src/page.ts', [`films${suffix}`]: 'src/films.ts' },
  define: { ...define, 'globalThis.customElements': 'undefined', customElements: 'undefined' },
  alias: { 'bloddie/element': `${player}/element.ts` },
  plugins: [
    {
      name: 'one file',
      setup: (b) => (
        b.onResolve({ filter: /^\.\/index\.js$/ }, () => ({ path: `${player}/index.ts` })),
        b.onResolve({ filter: /^\.\/interact\.js$/ }, () => ({ path: `${player}/interact.ts` })),
        b.onResolve({ filter: /^\.\/svg\.js$/ }, () => ({ path: './svg.js', external: true }))
      ),
    },
    replace({ 'download.ts': 'download.ts' }),
  ],
})

await Promise.all([
  build(pages(common.define)),
  build({ ...common, entryPoints: { score: `${player}/worker/score.ts`, sound: `${player}/sound.ts`, interact: `${player}/interact.ts` } }),
  build(pages({ ...common.define, COMPILED_SOUND: 'true' }, '-sound')),
  build({
    ...common,
    entryPoints: { css: 'src/css.ts' },
    define: { ...common.define, 'globalThis.customElements': 'undefined', customElements: 'undefined' },
    alias: { 'bloddie/element': `${player}/element.ts` },
    plugins: [{ name: 'one file', setup: (b) => b.onResolve({ filter: /^\.\/index\.js$/ }, () => ({ path: here('src/sheet.ts') })) }],
  }),
  ...WORKERS.flatMap((name) => [worker(name), worker(name, true)]),
])

separate(resolve(outdir, 'score.js'))
for (const name of ['page', 'films']) for (const suffix of ['', '-sound']) await shrink(resolve(outdir, `${name}${suffix}.js`), !!suffix)
for (const name of WORKERS) for (const suffix of ['', '-sound']) await shrink(resolve(outdir, `${name}${suffix}.js`))
await shrink(resolve(outdir, 'css.js'))

if (!process.argv.includes('--js')) {
  mkdirSync(outdir, { recursive: true })
  await promisify(execFile)(here('../../scripts/build-tiny-wasm.sh'), [resolve(outdir, 'clock.wasm')])
}

/** `bloddie/optimized` uses the single unified player (`./index.js`) with still support and format checks. */
await build({
  ...common,
  outdir: here('../player/dist'),
  entryPoints: { optimized: 'src/optimized-element.ts' },
  external: ['./index.js', './svg.js', './interact.js', './sound.js'],
  define: { FINISHED: 'false', ENGINE: 'true', ACTS: 'true', MAIN: 'true', COMPILED_SOUND: 'true', 'globalThis.customElements': 'undefined', customElements: 'undefined' },
  alias: { 'bloddie/element': `${player}/element.ts` },
  plugins: [
    {
      name: 'unified-optimized',
      setup({ onResolve }) {
        onResolve({ filter: /^\.\/index\.js$/ }, ({ importer }) => (importer.endsWith('/player/src/element.ts') ? { path: here('src/optimized.ts') } : { path: './index.js', external: true }))
        onResolve({ filter: /player\/src\/index\.ts$/ }, ({ importer }) => (importer.endsWith('/tiny/src/optimized.ts') ? { path: './index.js', external: true } : undefined))
      },
    },
  ],
})
writeFileSync(here('../player/dist/optimized.d.ts'), "export { BloddiePlayer } from './element.js'\nexport { configure, Player, stats } from './index.js'\n")
await shrink(here('../player/dist/optimized.js'))
const both = readFileSync(here('../player/dist/optimized.js'))
console.log(`optimized.js       ${both.length} bytes, ${gzipSync(both, { level: 9 }).length} gzip, ${brotliCompressSync(both).length} brotli`)

for (const name of ['page.js', 'films.js', 'css.js', ...WORKERS.map((name) => `${name}.js`), 'clock.wasm']) {
  if (!existsSync(resolve(outdir, name))) continue
  const data = readFileSync(resolve(outdir, name))
  console.log(`${name.padEnd(18)} ${data.length} bytes, ${gzipSync(data, { level: 9 }).length} gzip, ${brotliCompressSync(data).length} brotli`)
}
if (gzipSync(readFileSync(resolve(outdir, 'page.js')), { level: 9 }).length > 5050) throw new Error('page.js is larger than 5050 bytes')
if (gzipSync(readFileSync(resolve(outdir, 'css.js')), { level: 9 }).length > 4300) throw new Error('css.js is larger than 4300 bytes')
