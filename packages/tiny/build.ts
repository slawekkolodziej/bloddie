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
import { CORE, SHAPES, SHEET } from '../rive/parts.ts'
import { workerFor } from '../core/src/program.ts'
import { separate, shrink } from '../player/shrink.ts'
import { BUILDS, rendererMask, workerOf } from './parts.ts'
import { fileOf, levelOf, LEVELS, wholeOf, workerOf as workerOfLevel } from './levels.ts'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const outdir = here('../core/dist/compiled')
const player = here('../player/src')

/** The worker for files with a state machine. */
const ACTS = 'raster-acts'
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
/** For the pages, and with `test/draw.ts` for whoever wants to see single frames. */
const worker = (name: string, sound = false) => {
  const more = name === ACTS ? '-acts' : name.includes('images') ? '-images' : ''
  const files = { 'engine.ts': name === 'raster' ? 'engine.ts' : `${name}.ts`, 'load.ts': `load${more}.ts`, ...(name.startsWith('canvas') && { 'animation.ts': `painter${more}.ts` }) }
  const entryPoints = sound ? { [`${name}-sound`]: `${player}/worker/main.ts` } : { [name]: `${player}/worker/main.ts`, [`${name}.test`]: 'test/draw.ts' }
  return build({ ...common, define: { ...common.define, ACTS: String(name === ACTS), COMPILED_SOUND: String(sound) }, entryPoints, plugins: [replace(files)] })
}
/** A page whose compiled files have a state machine gets these in the place of page.js, films.js and its worker, and acts.js when such a file starts. */
const acting = { define: { ...common.define, ACTS: 'true' } }
const pages = (define: Record<string, string>, suffix = ''): BuildOptions => ({
  ...common, entryPoints: { [`page${suffix}`]: 'src/page.ts', [`films${suffix}`]: 'src/films.ts' }, define: { ...define, 'globalThis.customElements': 'undefined', customElements: 'undefined' }, alias: { 'bloddie/element': `${player}/element.ts` },
  plugins: [{ name: 'one file', setup: (b) => (b.onResolve({ filter: /^\.\/index\.js$/ }, () => ({ path: `${player}/index.ts` })), b.onResolve({ filter: /^\.\/interact\.js$/ }, () => ({ path: `${player}/interact.ts` })), b.onResolve({ filter: /^\.\/svg\.js$/ }, () => ({ path: './svg.js', external: true }))) }, replace({ 'download.ts': 'download.ts' })],
})

await Promise.all([
  build(pages(common.define)),
  build({ ...common, entryPoints: { score: `${player}/worker/score.ts`, sound: `${player}/sound.ts`, interact: `${player}/interact.ts` } }),
  build(pages({ ...common.define, COMPILED_SOUND: 'true' }, '-sound')),
  build(pages({ ...acting.define, COMPILED_SOUND: 'true' }, '-acts-sound')),
  build(pages(acting.define, '-acts')),
  // The state machine itself. Its wasm is rig.wasm, next to it.
  build({ ...common, define: acting.define, entryPoints: { acts: 'src/acts.ts' } }),
  build({ ...common, entryPoints: { css: 'src/css.ts' }, define: { ...common.define, 'globalThis.customElements': 'undefined', customElements: 'undefined' }, alias: { 'bloddie/element': `${player}/element.ts` }, plugins: [{ name: 'one file', setup: (b) => b.onResolve({ filter: /^\.\/index\.js$/ }, () => ({ path: here('src/sheet.ts') })) }] }),
  ...[...WORKERS, ACTS].flatMap((name) => [worker(name), worker(name, true)]),
  // For pages that make a player of the base and a patch.
  build({ ...common, outdir: here('../core/dist/levels'), entryPoints: { patch: 'src/patch-worker.ts' } }),
  // What the plugins write into pages with both kinds of files. It is text for them, not a file of the page.
  build({ ...common, format: 'iife', splitting: false, outdir: here('../core/dist/levels'), entryPoints: { lend: 'src/level.ts' } }),
])
separate(resolve(outdir, 'score.js'))
// Keep the ordinary workers below their pre-machine sizes even when bundling changes local names.
for (const name of ['page', 'films']) for (const suffix of ['', '-acts', '-sound', '-acts-sound']) await shrink(resolve(outdir, `${name}${suffix}.js`), !!suffix)
for (const name of [...WORKERS, ACTS]) for (const suffix of ['', '-sound']) await shrink(resolve(outdir, `${name}${suffix}.js`))
await shrink(resolve(outdir, 'css.js'))
if (!process.argv.includes('--js')) {
  mkdirSync(outdir, { recursive: true })
  // The base, and a patch to it for every other level.
  const levels = promisify(execFile)(here('../../scripts/build-levels.sh'), [here('../core/dist/levels'), ...Object.entries(LEVELS).map(([name, { programs, parts }]) => `${name}=${programs ? 'programs' : 'lottie'}:${parts}`)])
  await Promise.all([levels, promisify(execFile)(here('../../scripts/build-rig-wasm.sh'), [resolve(outdir, 'rig.wasm')]), ...Object.entries(BUILDS).map(([name, parts]) => promisify(execFile)(here('../../scripts/build-tiny-wasm.sh'), [resolve(outdir, `${name}.wasm`), ...parts]))])
}

/** One copy of the page code. Each kind of worker gets its own instance, with its own canvases and queue. */
const external = ['./svg.js', './interact.js', './sound.js']
const factory = await build({
  ...common, write: false, external, define: { FINISHED: 'false', ENGINE: 'true', ACTS: 'true', MAIN: 'false', COMPILED_SOUND: 'false' },
  stdin: { contents: "import { configure, stats, Player } from './index.ts'; import { close } from './page.ts'; api = { configure, stats, Player, close }", resolveDir: player },
  plugins: [replace({ 'download.ts': 'optimized-download.ts' })],
  banner: { js: 'export function create(stream,level){let api;' }, footer: { js: 'return api}' },
})
// Bundlers need each URL written out. Only the files of a player that starts are fetched: its worker, and the base and its patch. The finished build is
// for when those two do not make a player. Where the browser draws there are no levels.
const variants = ['acts', 'reel'].flatMap((kind) => [...Object.keys(SHAPES), SHEET, ...Object.keys(CORE).map((name) => name + '-core')].map((name) => kind + '-' + name))
const standalone = [...variants.filter((name) => !levelOf(name)), ...Object.keys(SHAPES).map(name => `acts-${name}-mark`)]
const assets = [...Object.keys(LEVELS).map((name) => [name, workerOfLevel(name), wholeOf(name)]), ...standalone.map((name) => [name, workerFor(name), 'riv/' + name + '.wasm'])]
const urls = assets.map(([name, worker, wasm]) =>
  `"${name}":()=>({workerUrl:new URL('./plugins/${worker}', import.meta.url),wasmUrl:new URL('./plugins/${wasm}', import.meta.url)})`)
const sounding = assets.filter(([, worker]) => worker!.startsWith('riv/')).map(([name, worker]) =>
  `"${name}":()=>new URL('./plugins/${worker!.replace('.js', '-sound.js')}', import.meta.url)`)
const patches = Object.keys(LEVELS).map((name) => `"${name}":()=>new URL('./plugins/levels/${fileOf(name)}', import.meta.url)`)
const levels = Object.fromEntries([...Object.keys(BUILDS), ...variants].flatMap((build) => (levelOf(build) ? [[build, levelOf(build)]] : [])))
const masks = Object.fromEntries(Object.entries(BUILDS).map(([name, parts]) => [name, rendererMask(parts)]))
const machine = `export const masks=${JSON.stringify(masks)};export const machine=sound=>[sound?new URL('./plugins/compiled/raster-acts-sound.js',import.meta.url):new URL('./plugins/compiled/raster-acts.js',import.meta.url),new URL('./plugins/compiled/acts.js',import.meta.url),new URL('./plugins/compiled/rig.wasm',import.meta.url)];`
await build({
  ...common, outdir: here('../player/dist'), entryPoints: { optimized: 'src/optimized-element.ts' }, external,
  define: { FINISHED: 'false', ENGINE: 'true', ACTS: 'true', MAIN: 'false', 'globalThis.customElements': 'undefined', customElements: 'undefined' }, alias: { 'bloddie/element': `${player}/element.ts` },
  plugins: [{
    name: 'players',
    setup({ onLoad, onResolve }) {
      onResolve({ filter: /^players$/ }, () => ({ path: 'players', namespace: 'players' }))
      onLoad({ filter: /./, namespace: 'players' }, () => ({ contents: factory.outputFiles[0]!.text + machine + 'export const files={' + urls.join() + '};export const patches={' + patches.join() + '};const audio={' + sounding.join() + "};export const sounding=name=>audio[name]?.()??new URL('./plugins/compiled/raster-images-slots-sound.js', import.meta.url);export const score=name=>audio[name]?new URL('./plugins/riv/score.js',import.meta.url):new URL('./plugins/compiled/score.js',import.meta.url);export const patcher=()=>new URL('./plugins/levels/patch.js', import.meta.url);export const levels=" + JSON.stringify(levels), resolveDir: player }))
      onResolve({ filter: /^\.\/index\.js$/ }, () => ({ path: here('src/optimized.ts') }))
    },
  }],
})
// The same two as in the player, with the same types.
writeFileSync(here('../player/dist/optimized.d.ts'), "export { BloddiePlayer } from './element.js'\nexport { configure, Player, stats } from './index.js'\n")
await shrink(here('../player/dist/optimized.js'))
const both = readFileSync(here('../player/dist/optimized.js'))
console.log(`optimized.js       ${both.length} bytes, ${gzipSync(both, { level: 9 }).length} gzip, ${brotliCompressSync(both).length} brotli`)

for (const name of ['page.js', 'films.js', 'page-acts.js', 'acts.js', 'rig.wasm', 'css.js', ...[...WORKERS, ACTS].map((name) => `${name}.js`), ...Object.keys(BUILDS).map((name) => `${name}.wasm`)]) {
  if (!existsSync(resolve(outdir, name))) continue
  const data = readFileSync(resolve(outdir, name))
  console.log(`${name.padEnd(18)} ${data.length} bytes, ${gzipSync(data, { level: 9 }).length} gzip, ${brotliCompressSync(data).length} brotli`)
}
let over = false
for (const [name, { limit }] of Object.entries(LEVELS)) {
  const file = here(`../core/dist/levels/${fileOf(name)}`)
  if (!existsSync(file)) continue
  const data = readFileSync(file)
  const size = gzipSync(data, { level: 9 }).length / 1024
  over ||= size > limit
  console.log(`levels/${fileOf(name).padEnd(24)} ${size.toFixed(2).padStart(6)} KB gzip of ${limit}, ${(brotliCompressSync(data).length / 1024).toFixed(2).padStart(6)} KB brotli ${size > limit ? 'OVER BUDGET' : 'ok'}`)
}
if (over) process.exit(1)
// Whatever the player learns that needs the engine has to fall out here: see `ENGINE` in packages/player/src/build.d.ts.
if (gzipSync(readFileSync(resolve(outdir, 'page.js')), { level: 9 }).length > 5050) throw new Error('page.js is larger than 5050 bytes')
if (gzipSync(readFileSync(resolve(outdir, 'css.js')), { level: 9 }).length > 4300) throw new Error('css.js is larger than 4300 bytes')
