/**
 * Builds the live `.riv` translator (`--live` -> `bloddie/riv` in player/dist/) and the explicit `render="canvas"`
 * sheet players (`reel-sheet.wasm`, `acts-sheet.wasm` in core/dist/riv/).
 * Compiled raster `.riv` programs run directly in the single unified player (`engine.wasm` + `reel.wasm` + `acts.wasm`).
 * `--js` leaves out the wasm.
 */
import { emitted, separate, shrink } from '../player/shrink.ts'
import { execFile } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { build, type BuildOptions, type Plugin } from 'esbuild'
import { SHEET } from './parts.ts'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const live = process.argv.includes('--live')
const outdir = here(live ? '../player/dist' : '../core/dist/riv')
const player = here('../player/src')
mkdirSync(outdir, { recursive: true })

if (!live) {
  for (const name of readdirSync(outdir)) {
    if (name.endsWith('.wasm') && name !== `reel-${SHEET}.wasm` && name !== `acts-${SHEET}.wasm`) rmSync(`${outdir}/${name}`, { force: true })
    if (/^(acts|gate)/.test(name) && name.endsWith('.js')) rmSync(`${outdir}/${name}`, { force: true })
  }
}

/** What the script gets, and what the file may take in KB of gzip. */
const wasm: Record<string, [string[], number]> = live
  ? {}
  : {
      [`reel-${SHEET}`]: [['sheet'], 28.5],
      [`acts-${SHEET}`]: [['sheet', 'acts'], 43.5],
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
      worker('canvas', { 'engine.ts': 'src/canvas.ts', 'animation.ts': '../tiny/src/painter.ts' }),
      build({ ...common, entryPoints: { page: 'src/page.ts' }, plugins: [aliased(), replace({ ...page, 'sound.js': '', 'download.ts': '../tiny/src/download.ts' })] }),
      build({ ...common, define: { ...common.define, COMPILED_SOUND: 'true' }, entryPoints: { 'page-sound': 'src/page.ts' }, plugins: [aliased(), replace({ ...page, 'sound.js': '../player/src/sound.ts', 'download.ts': '../tiny/src/download.ts' })] }),
    ])

if (!live) separate(`${outdir}/score.js`)
if (!live) for (const name of ['canvas', 'canvas-sound', 'page', 'page-sound']) await shrink(`${outdir}/${name}.js`, name.startsWith('page'))

/** The element of the plugins, on top of the player's. */
function aliased(): Plugin {
  return { name: 'element', setup: (b) => b.onResolve({ filter: /^bloddie\/element$/ }, ({ importer }) => ({ path: importer.endsWith('/core/src/element.ts') ? `${player}/element.ts` : here('../core/src/element.ts') })) }
}
if (live) copyFileSync(here('src/riv.d.ts'), `${outdir}/riv.d.ts`)
if (live) {
  const worker = `${outdir}/riv-worker.js`
  writeFileSync(worker, emitted(readFileSync(worker, 'utf8')))
  if (!process.argv.includes('--js')) await promisify(execFile)('sh', ['scripts/build-translator.sh', outdir], { cwd: here('../..') })
} else if (!process.argv.includes('--js')) await Promise.all(Object.entries(wasm).map(([name, [parts]]) => promisify(execFile)(here('../../scripts/build-reel-wasm.sh'), [`${outdir}/${name}.wasm`, ...parts])))

const limits: Record<string, number> = { ...(live ? { 'riv.js': 6, 'riv-worker.js': 13, 'riv.wasm': 103.4, 'riv-sound.wasm': 2.2, 'riv-watermark.wasm': 1.55, 'riv-text.wasm': 38.5, 'riv-layouts.wasm': 24, 'riv-data.wasm': 11, 'riv-nested.wasm': 11.5 } : { 'page.js': 6.6, 'canvas.js': 10.2 }), ...Object.fromEntries(Object.entries(wasm).map(([name, [, limit]]) => [`${name}.wasm`, limit])) }
let over = false
for (const [name, limit] of Object.entries(limits)) {
  if (!existsSync(`${outdir}/${name}`)) continue
  const data = readFileSync(`${outdir}/${name}`)
  const size = gzipSync(data, { level: 9 }).length / 1024
  over ||= size > limit
  console.log(`${name.padEnd(20)} ${size.toFixed(2).padStart(7)} KB gzip of ${limit}, ${(brotliCompressSync(data).length / 1024).toFixed(2).padStart(7)} KB brotli ${size > limit ? 'OVER BUDGET' : 'ok'}`)
}
if (over) process.exit(1)
