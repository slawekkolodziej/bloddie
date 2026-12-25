/**
 * Builds the players for compiled animations into the plugin's dist/compiled/, and says how large they are: the page's
 * part, a worker for each way to draw, and the builds of blood/tiny. `--js` leaves out the last.
 */
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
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
  define: { 'import.meta.url': '""' },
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
/** What the page loads for things that no compiled file has: images are pixels already, and sound takes the engine. */
const without: Plugin = {
  name: 'without',
  setup: (build) => {
    build.onResolve({ filter: /^\.\/(svg|sound)\.js$/ }, ({ path }) => ({ path, namespace: 'without' }))
    build.onLoad({ filter: /svg/, namespace: 'without' }, () => ({ contents: '' }))
    // It may be asked for all the same. The report of the build says which files had some.
    build.onLoad({ filter: /sound/, namespace: 'without' }, () => ({ contents: 'export class Sound { set() {} close() {} }' }))
  },
}
/** For the pages, and with `test/draw.ts` for whoever wants to see single frames. */
const worker = (name: string) => {
  const more = name.includes('images') ? '-images' : ''
  const files = { 'engine.ts': name === 'raster' ? 'engine.ts' : `${name}.ts`, 'load.ts': `load${more}.ts`, ...(name.startsWith('canvas') && { 'animation.ts': `painter${more}.ts` }) }
  return build({ ...common, entryPoints: { [name]: `${player}/worker/main.ts`, [`${name}.test`]: 'test/draw.ts' }, plugins: [replace(files)] })
}

await Promise.all([
  build({ ...common, entryPoints: { page: 'src/page.ts' }, define: { ...common.define, 'globalThis.customElements': 'undefined', customElements: 'undefined' }, alias: { 'bloddie/element': `${player}/element.ts` }, plugins: [{ name: 'one file', setup: (b) => b.onResolve({ filter: /^\.\/index\.js$/ }, () => ({ path: `${player}/index.ts` })) }, without, replace({ 'download.ts': 'download.ts' })] }),
  ...WORKERS.map(worker),
])
if (!process.argv.includes('--js')) {
  mkdirSync(outdir, { recursive: true })
  await Promise.all(Object.entries(BUILDS).map(([name, parts]) => promisify(execFile)(here('../../scripts/build-tiny-wasm.sh'), [resolve(outdir, `${name}.wasm`), ...parts])))
}
for (const name of ['page.js', ...WORKERS.map((name) => `${name}.js`), ...Object.keys(BUILDS).map((name) => `${name}.wasm`)]) {
  if (!existsSync(resolve(outdir, name))) continue
  const data = readFileSync(resolve(outdir, name))
  console.log(`${name.padEnd(18)} ${data.length} bytes, ${gzipSync(data, { level: 9 }).length} gzip, ${brotliCompressSync(data).length} brotli`)
}
