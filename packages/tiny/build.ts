/**
 * Builds controlled-CSS (`css.js`) for build plugins and `bloddie/optimized` (`optimized.js`).
 * All non-CSS animations run in the single unified player (`engine.wasm` + wasm-split modules).
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { build, type BuildOptions } from 'esbuild'
import { shrink } from '../player/shrink.ts'

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url))
const outdir = here('../core/dist/compiled')
const player = here('../player/src')

rmSync(here('../core/dist/levels'), { recursive: true, force: true })
if (existsSync(outdir)) rmSync(outdir, { recursive: true, force: true })
mkdirSync(outdir, { recursive: true })

const common = {
  absWorkingDir: here('.'),
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  outdir,
  logLevel: 'warning',
  define: { 'import.meta.url': '""', FINISHED: 'true', ENGINE: 'false', ACTS: 'false', MAIN: 'false', PROGRAMS: 'false', COMPILED_SOUND: 'false' },
} satisfies BuildOptions

await build({
  ...common,
  entryPoints: { css: 'src/css.ts' },
  define: { ...common.define, 'globalThis.customElements': 'undefined', customElements: 'undefined' },
  alias: { 'bloddie/element': `${player}/element.ts` },
  plugins: [
    {
      name: 'one file',
      setup: (b) => b.onResolve({ filter: /^\.\/index\.js$/ }, () => ({ path: here('src/sheet.ts') })),
    },
  ],
})

await shrink(resolve(outdir, 'css.js'))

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

for (const [label, path] of [['css.js', resolve(outdir, 'css.js')], ['optimized.js', here('../player/dist/optimized.js')]] as const) {
  const data = readFileSync(path)
  console.log(`${label.padEnd(18)} ${data.length} bytes, ${gzipSync(data, { level: 9 }).length} gzip, ${brotliCompressSync(data).length} brotli`)
}
if (gzipSync(readFileSync(resolve(outdir, 'css.js')), { level: 9 }).length > 4300) throw new Error('css.js is larger than 4300 bytes')
