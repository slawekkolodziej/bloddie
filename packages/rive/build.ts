/**
 * Builds the players for .riv files, and says how large they are. Made of the player's own sources and those of packages/tiny, with some files in the place of
 * others. `--live` is `bloddie/riv`, which takes the files as they are and goes to the player's package; the others, for compiled files, go to the plugins, into core/dist/riv/.
 * `--js` leaves out the wasm.
 */
import { emitted, separate, shrink } from '../player/shrink.ts'
import { execFile } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { build, type BuildOptions, type Plugin } from 'esbuild'
import { CORE, SHAPES, SHEET } from './parts.ts'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const live = process.argv.includes('--live')
const outdir = here(live ? '../player/dist' : '../core/dist/riv')
const player = here('../player/src')
mkdirSync(outdir, { recursive: true })

/** What the script gets, and what the file may take in KB of gzip. */
const wasm: Record<string, [string[], number]> = live
  ? {}
  : {
      'reel-shapes': [SHAPES.shapes!, 39], 'reel-lines': [SHAPES.lines!, 43.5], 'reel-drawings': [SHAPES.drawings!, 50.5], 'reel-all': [SHAPES.all!, 66], 'reel-pictures': [SHAPES.pictures!, 58.5], 'reel-full': [SHAPES.full!, 74.5], [`reel-${SHEET}`]: [['sheet'], 28.5],
      'acts-shapes': [['acts', ...SHAPES.shapes!], 53.5], 'acts-lines': [['acts', ...SHAPES.lines!], 58.5], 'acts-drawings': [['acts', ...SHAPES.drawings!], 65.5], 'acts-all': [['acts', ...SHAPES.all!], 81], 'acts-pictures': [['acts', ...SHAPES.pictures!], 73.5], 'acts-full': [['acts', ...SHAPES.full!], 89], [`acts-${SHEET}`]: [['sheet', 'acts'], 43.5],
    }

if (!live) for (const [name, parts] of Object.entries(SHAPES)) {
  wasm[`acts-${name}-mark`] = [['acts', 'watermark', ...parts], wasm[`acts-${name}`]![1] + 1]
}

if (!live) for (const [name, [reel, acts]] of Object.entries(CORE)) {
  const parts = ['core', ...SHAPES[name]!]
  wasm[`reel-${name}-core`] = [parts, reel]
  wasm[`acts-${name}-core`] = [['acts', ...parts], acts]
}

const common = {
  absWorkingDir: here('.'), bundle: true, format: 'esm', target: 'es2022', minify: true, outdir, logLevel: 'warning',
  define: {
    FINISHED: String(!live), ENGINE: 'true', ACTS: 'true', MAIN: 'false', LIVE: `${live}`, PROGRAMS: 'true', COMPILED_SOUND: `${live}`,
    // The plugin says where the files are. Bundlers must not look for others.
    ...(!live && { 'import.meta.url': '""' }),
    // Those who share a page with another player have a head start of their own.
    'globalThis.bloddieEarly': 'globalThis.bloddieEarlyRiv',
    // Only page.ts defines the element.
    'globalThis.customElements': 'undefined', customElements: 'undefined',
  },
} satisfies BuildOptions

/** Puts files in the place of others of the player, by name; `''` for an empty one. */
const replace = (files: Record<string, string>): Plugin => ({
  name: 'replace',
  setup: (b) => {
    b.onResolve({ filter: /\.[jt]s$/ }, ({ importer, path }) => {
      if (importer.endsWith('/score.ts') || importer.endsWith('/engine.ts')) return
      const file = files[basename(path)]
      if (file === undefined || !(importer.startsWith(player) || importer.endsWith('/core/src/element.ts'))) return undefined
      return file ? { path: here(file) } : { path, namespace: 'nothing' }
    })
    b.onLoad({ filter: /.*/, namespace: 'nothing' }, () => ({ contents: '' }))
  },
})
/** The names of the live files, which bundlers have to find written out. */
const named: Plugin = {
  name: 'named',
  setup: (b) => b.onLoad({ filter: /player\/src\/(page|worker\/load)\.ts$/ }, ({ path }) => ({ loader: 'ts', contents: readFileSync(path, 'utf8').replaceAll('worker.js', 'riv-worker.js').replaceAll('engine.wasm', 'riv.wasm') })),
}
const worker = (name: string, files: Record<string, string>, ...plugins: Plugin[]) => Promise.all((live ? [''] : ['', '-sound']).map(suffix => build({
  ...common, define: { ...common.define, COMPILED_SOUND: String(live || !!suffix) },
  entryPoints: { [name + suffix]: `${player}/worker/main.ts` },
  plugins: [...plugins, ...(live ? [named] : []), replace({ 'load.ts': 'src/load.ts', 'animation.ts': 'src/animation.ts', ...files })],
})))
/** The engine of packages/tiny that takes images, in the place of the one that does not. */
const pictured: Plugin = {
  name: 'pictured',
  setup: (b) => b.onResolve({ filter: /tiny\/src\/engine\.ts$/ }, ({ importer }) => (importer === here('src/acting.ts') ? { path: here('../tiny/src/raster-images.ts') } : undefined)),
}
/** What needs a page that can do more is in there: of all that, only state machines are left. */
const page = { 'index.js': '../player/src/index.ts', 'interact.js': '../player/src/interact.ts', 'svg.js': '' }

await Promise.all(live
  ? [
      worker('riv-worker', { 'engine.ts': 'src/translate.ts', 'animation.ts': 'src/translate.ts', 'load.ts': 'src/load-translate.ts' }, pictured),
      build({ ...common, entryPoints: { 'riv-score': 'src/score.ts' } }),
      build({ ...common, entryPoints: { riv: 'src/page.ts' }, external: ['./sound.js'], alias: { 'bloddie/element': `${player}/element.ts` }, plugins: [named, replace(page)] }),
    ]
  : [
      build({ ...common, entryPoints: { score: `${player}/worker/score.ts` } }),
      worker('acts', { 'engine.ts': 'src/acting.ts' }),
      worker('acts-images', { 'engine.ts': 'src/acting.ts', 'load.ts': 'src/load-images.ts' }, pictured),
      worker('canvas', { 'engine.ts': 'src/canvas.ts', 'animation.ts': '../tiny/src/painter.ts' }),
      build({ ...common, entryPoints: { gate: 'src/gate.ts' } }),
      build({ ...common, entryPoints: { page: 'src/page.ts' }, plugins: [aliased(), replace({ ...page, 'sound.js': '', 'download.ts': '../tiny/src/download.ts' })] }),
      build({ ...common, define: { ...common.define, COMPILED_SOUND: 'true' }, entryPoints: { 'page-sound': 'src/page.ts' }, plugins: [aliased(), replace({ ...page, 'sound.js': '../player/src/sound.ts', 'download.ts': '../tiny/src/download.ts' })] }),
    ])
// Use the same second minification pass as the other compiled workers.
if (!live) separate(`${outdir}/score.js`)
if (!live) for (const name of ['acts', 'acts-images', 'canvas', 'acts-sound', 'acts-images-sound', 'canvas-sound', 'page', 'page-sound']) await shrink(`${outdir}/${name}.js`, name.startsWith('page'))

/** The element of the plugins, on top of the player's. */
function aliased(): Plugin {
  return { name: 'element', setup: (b) => b.onResolve({ filter: /^bloddie\/element$/ }, ({ importer }) => ({ path: importer.endsWith('/core/src/element.ts') ? `${player}/element.ts` : here('../core/src/element.ts') })) }
}
if (live) copyFileSync(here('src/riv.d.ts'), `${outdir}/riv.d.ts`)
if (live) {
  const worker = `${outdir}/riv-worker.js`
  writeFileSync(worker, emitted(readFileSync(worker, 'utf8')))
  // The plugins later install the same files at these paths.
  mkdirSync(`${outdir}/plugins/riv`, { recursive: true })
  for (const kind of ['acts', 'reel']) for (const name in SHAPES) for (const suffix of ['', ...(CORE[name] ? ['-core'] : []), ...(kind === 'acts' ? ['-mark'] : [])]) {
    const file = `${kind}-${name}${suffix}.wasm`
    copyFileSync(here(`../core/dist/riv/${file}`), `${outdir}/plugins/riv/${file}`)
  }
  if (!process.argv.includes('--js')) await promisify(execFile)('sh', ['scripts/build-translator.sh', outdir], { cwd: here('../..') })
} else if (!process.argv.includes('--js')) await Promise.all(Object.entries(wasm).map(([name, [parts]]) => promisify(execFile)(here('../../scripts/build-reel-wasm.sh'), [`${outdir}/${name}.wasm`, ...parts])))

const limits: Record<string, number> = { ...(live ? { 'riv.js': 6, 'riv-worker.js': 13, 'riv.wasm': 103.4, 'riv-sound.wasm': 2.2, 'riv-watermark.wasm': 1.55, 'riv-text.wasm': 38.5, 'riv-layouts.wasm': 24, 'riv-data.wasm': 11, 'riv-nested.wasm': 11.5 } : { 'page.js': 6.6, 'gate.js': 1.4, 'acts.js': 9.2, 'acts-images.js': 10.5, 'canvas.js': 10.2 }), ...Object.fromEntries(Object.entries(wasm).map(([name, [, limit]]) => [`${name}.wasm`, limit])) }
let over = false
for (const [name, limit] of Object.entries(limits)) {
  if (!existsSync(`${outdir}/${name}`)) continue
  const data = readFileSync(`${outdir}/${name}`)
  const size = gzipSync(data, { level: 9 }).length / 1024
  over ||= size > limit
  console.log(`${name.padEnd(20)} ${size.toFixed(2).padStart(7)} KB gzip of ${limit}, ${(brotliCompressSync(data).length / 1024).toFixed(2).padStart(7)} KB brotli ${size > limit ? 'OVER BUDGET' : 'ok'}`)
}
if (over) process.exit(1)
