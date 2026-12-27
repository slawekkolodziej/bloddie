/**
 * Builds the players for compiled animations into the plugin's dist/compiled/, and says how large they are: the page's
 * part, a worker for each way to draw, and the builds of blood/tiny. `--js` leaves out the last.
 */
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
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
  define: { 'import.meta.url': '""', ENGINE: 'false', MAIN: 'false' },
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
  build({ ...common, entryPoints: { page: 'src/page.ts', films: 'src/films.ts' }, define: { ...common.define, 'globalThis.customElements': 'undefined', customElements: 'undefined' }, alias: { 'bloddie/element': `${player}/element.ts` }, plugins: [{ name: 'one file', setup: (b) => b.onResolve({ filter: /^\.\/index\.js$/ }, () => ({ path: `${player}/index.ts` })) }, replace({ 'download.ts': 'download.ts' })] }),
  build({ ...common, entryPoints: { css: 'src/css.ts' }, define: { ...common.define, 'globalThis.customElements': 'undefined', customElements: 'undefined' }, alias: { 'bloddie/element': `${player}/element.ts` }, plugins: [{ name: 'one file', setup: (b) => b.onResolve({ filter: /^\.\/index\.js$/ }, () => ({ path: here('src/sheet.ts') })) }] }),
  ...WORKERS.map(worker),
])
if (!process.argv.includes('--js')) {
  mkdirSync(outdir, { recursive: true })
  await Promise.all(Object.entries(BUILDS).map(([name, parts]) => promisify(execFile)(here('../../scripts/build-tiny-wasm.sh'), [resolve(outdir, `${name}.wasm`), ...parts])))
}

/**
 * The player for what `optimize()` gives, into the package next to the engine, whose files it finds there. `compiled:` before a path is another copy of
 * that module and all that it imports, for compiled files: with the worker and the wasm for those, and without what only the engine has.
 */
const COMPILED: [RegExp, string][] = [[/\bENGINE\b/g, 'false'], [/(['"`]\.\/|['"`])worker\.js/g, '$1plugins/compiled/raster-images-slots.js'], [/\.\/engine\.wasm/g, './plugins/compiled/all-slots.wasm']]
await build({
  ...common, outdir: here('../player/dist'), entryPoints: { optimized: 'src/optimized-element.ts' }, external: ['./svg.js', './interact.js', './sound.js'],
  define: { ENGINE: 'true', MAIN: 'false', 'globalThis.customElements': 'undefined', customElements: 'undefined' }, alias: { 'bloddie/element': `${player}/element.ts` },
  plugins: [{
    name: 'both',
    setup({ onLoad, onResolve }) {
      onResolve({ filter: /^compiled:/ }, ({ path, resolveDir }) => ({ path: resolve(resolveDir, path.slice(9)), namespace: 'compiled' }))
      onResolve({ filter: /./, namespace: 'compiled' }, ({ path, resolveDir }) => {
        // What the player only loads later is for the engine.
        if (path.endsWith('.js')) return { path, external: true }
        // tiny/src/download.ts imports the other one.
        const at = resolve(resolveDir, path)
        return { path: at === `${player}/download.ts` && resolveDir === player ? here('src/download.ts') : at, namespace: 'compiled' }
      })
      onLoad({ filter: /./, namespace: 'compiled' }, ({ path }) => ({ contents: COMPILED.reduce((code, [from, to]) => code.replace(from, to), readFileSync(path, 'utf8')), loader: 'ts', resolveDir: dirname(path) }))
      onResolve({ filter: /^\.\/index\.js$/ }, () => ({ path: here('src/optimized.ts') }))
    },
  }],
})
// The same two as in the player, with the same types.
writeFileSync(here('../player/dist/optimized.d.ts'), "export { BloddiePlayer } from './element.js'\nexport { configure, Player, stats } from './index.js'\n")
const both = readFileSync(here('../player/dist/optimized.js'))
console.log(`optimized.js       ${both.length} bytes, ${gzipSync(both, { level: 9 }).length} gzip, ${brotliCompressSync(both).length} brotli`)

for (const name of ['page.js', 'films.js', 'css.js', ...WORKERS.map((name) => `${name}.js`), ...Object.keys(BUILDS).map((name) => `${name}.wasm`)]) {
  if (!existsSync(resolve(outdir, name))) continue
  const data = readFileSync(resolve(outdir, name))
  console.log(`${name.padEnd(18)} ${data.length} bytes, ${gzipSync(data, { level: 9 }).length} gzip, ${brotliCompressSync(data).length} brotli`)
}
// Whatever the player learns that needs the engine has to fall out here: see `ENGINE` in packages/player/src/build.d.ts.
if (gzipSync(readFileSync(resolve(outdir, 'page.js')), { level: 9 }).length > 5050) throw new Error('page.js is larger than 5050 bytes')
if (gzipSync(readFileSync(resolve(outdir, 'css.js')), { level: 9 }).length > 4300) throw new Error('css.js is larger than 4300 bytes')
