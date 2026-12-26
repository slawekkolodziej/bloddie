/**
 * Builds the players for compiled animations into the plugin's dist/compiled/, and says how large they are: the page's
 * part, a worker for each way to draw, and the builds of blood/tiny. `--js` leaves out the last.
 */
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { build, type BuildOptions, type Plugin } from 'esbuild'
import { BUILDS, workerOf } from './parts.ts'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const outdir = here('../core/dist/compiled')
const player = here('../player/src')

/** The one for canvas and everything is for development, as no build makes files with both. */
const WORKERS = [...new Set([...Object.keys(BUILDS), 'clock-images', 'clock-slots', 'clock-images-slots'].map(workerOf))]

const common = {
  absWorkingDir: here('.'),
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  outdir,
  logLevel: 'warning',
  // The plugin says where the files are. Bundlers must not look for those of the live player.
  define: { 'import.meta.url': '""', ENGINE: 'false' },
} satisfies BuildOptions

/** The player's own worker, with some of its files replaced by those here. */
const replace = (files: Record<string, string>): Plugin => ({
  name: 'replace',
  setup: (build) =>
    build.onResolve({ filter: /\.ts$/ }, ({ importer, path }) => {
      const name = files[basename(path)]
      return name && (importer.startsWith(player) || importer === here('test/draw.ts')) ? { path: here(`src/${name}`) } : undefined
    }),
})
/** For the pages, and with `test/draw.ts` for whoever wants to see single frames. */
const worker = (name: string) => {
  const more = name.includes('images') ? '-images' : ''
  const files = { 'engine.ts': name === 'raster' ? 'engine.ts' : `${name}.ts`, 'load.ts': `load${more}.ts`, ...(name.startsWith('canvas') && { 'animation.ts': `painter${more}.ts` }) }
  return build({ ...common, entryPoints: { [name]: `${player}/worker/main.ts`, [`${name}.test`]: 'test/draw.ts' }, plugins: [replace(files)] })
}

await Promise.all([
  build({ ...common, entryPoints: { page: 'src/page.ts' }, define: { ...common.define, 'globalThis.customElements': 'undefined', customElements: 'undefined' }, alias: { 'bloddie/element': `${player}/element.ts` }, plugins: [{ name: 'one file', setup: (b) => b.onResolve({ filter: /^\.\/index\.js$/ }, () => ({ path: `${player}/index.ts` })) }, replace({ 'download.ts': 'download.ts' })] }),
  ...WORKERS.map(worker),
])
if (!process.argv.includes('--js')) {
  mkdirSync(outdir, { recursive: true })
  await Promise.all(Object.entries(BUILDS).map(([name, parts]) => promisify(execFile)(here('../../scripts/build-tiny-wasm.sh'), [resolve(outdir, `${name}.wasm`), ...parts])))
}

/**
 * The player for pages of a service, into the package next to the engine, which it falls back to. Names of files there are written as in the player, whose
 * worker and wasm it brings others for.
 */
const service = here('../player/dist')
const names: [string, string][] = [['worker.js', 'compiled.worker.js'], ['engine.wasm', 'plugins/compiled/all-slots.wasm']]
const both = { ...common, outdir: service, define: { ENGINE: 'true' } }
await Promise.all([
  build({ ...both, entryPoints: { compiled: 'src/service-element.ts' }, external: ['./svg.js', './interact.js', './sound.js'], plugins: [{ name: 'player', setup: (b) => b.onResolve({ filter: /^\.\/index\.js$/ }, () => ({ path: here('src/service.ts') })) }] }),
  build({ ...both, define: { ENGINE: 'false' }, entryPoints: { 'compiled.worker': 'src/either.ts' }, plugins: [replace({ 'engine.ts': 'raster-images-slots.ts', 'load.ts': 'load-images.ts' })] }),
])
for (const [name, own] of [['compiled.js', names], ['compiled.worker.js', names.slice(1)]] as const) {
  let code = readFileSync(resolve(service, name), 'utf8')
  for (const [from, to] of own) {
    if (!code.includes(`./${from}`)) throw new Error(`${name} knows nothing of ${from}`)
    code = code.replaceAll(new RegExp(`(["'\`](?:\\./)?)${from}`, 'g'), `$1${to}`)
  }
  writeFileSync(resolve(service, name), code)
  console.log(`${name.padEnd(18)} ${code.length} bytes, ${gzipSync(code, { level: 9 }).length} gzip, ${brotliCompressSync(code).length} brotli`)
}

for (const name of ['page.js', ...WORKERS.map((name) => `${name}.js`), ...Object.keys(BUILDS).map((name) => `${name}.wasm`)]) {
  if (!existsSync(resolve(outdir, name))) continue
  const data = readFileSync(resolve(outdir, name))
  console.log(`${name.padEnd(18)} ${data.length} bytes, ${gzipSync(data, { level: 9 }).length} gzip, ${brotliCompressSync(data).length} brotli`)
}
// Whatever the player learns that needs the engine has to fall out here: see `ENGINE` in packages/player/src/build.d.ts.
if (gzipSync(readFileSync(resolve(outdir, 'page.js')), { level: 9 }).length > 5000) throw new Error('page.js is larger than 5000 bytes')
