/**
 * Builds the plugins for all bundlers into the package of the player, into a folder of their own: dist/plugins/. What they share is there once, and with it
 * what packages/core and packages/tiny have built.
 */
import { copyFileSync, cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { brotliCompressSync } from 'node:zlib'
import { build } from 'esbuild'
import { declare, folder } from '../core/adapter.ts'

const root = folder(import.meta.url)
const dist = join(root, '../player/dist/plugins/')
const made = join(root, '../core/dist/')
rmSync(dist, { recursive: true, force: true })
// Not those that show single frames to tests. The licenses are with all others.
cpSync(made, dist, { recursive: true, filter: (path) => !/\.test\.js$|LICENSES\.txt$/.test(path) })

await build({
  define: { BLODDIE_PACKED: 'true' },
  absWorkingDir: root, bundle: true, format: 'esm', target: 'es2022', platform: 'node', splitting: true, minify: true, logLevel: 'warning', outdir: dist, external: ['astro', 'virtual:*'],
  entryPoints: {
    vite: '../vite/src/index.ts',
    rspack: '../rspack/src/index.ts', loader: '../rspack/src/loader.ts', app: '../rspack/src/app.ts',
    esbuild: '../esbuild/src/index.ts', bun: '../esbuild/src/bun.ts',
    astro: '../astro/src/index.ts', render: '../astro/src/render.ts', check: '../astro/src/check.ts',
    markup: '../core/src/markup.ts', optimize: '../core/src/optimize.ts', cli: '../core/src/cli.ts',
  },
})
// Without files and threads, for Cloudflare. Their tools make modules of the wasm that it imports.
await build({ absWorkingDir: root, bundle: true, format: 'esm', target: 'es2022', logLevel: 'warning', outdir: dist, external: ['node:*', 'module', '*.wasm'], minify: true, entryPoints: { 'optimize.workerd': '../core/src/workerd.ts' } })
const web = join(root, '../core/src/web-libraries.ts')
const browser = { absWorkingDir: root, bundle: true, format: 'esm', target: 'es2022', minify: true, outdir: dist } as const
await build({ ...browser, entryPoints: { 'optimize.browser': '../core/src/browser.ts' } })
await build({
  ...browser, entryPoints: { 'optimize-worker': '../core/src/optimize-worker.ts' },
  inject: [web], alias: { 'node:path': web, 'node:zlib': web, 'node:crypto': web },
  define: { 'process.versions.node': 'undefined' },
})
// From a source those files are in dist/ of its package. Here they are next to it.
for (const name of readdirSync(dist).filter((name) => name.endsWith('.js'))) {
  let code = readFileSync(dist + name, 'utf8').replace(/(["'`])\.\.\/dist\//g, '$1./')
  if (name === 'optimize-worker.js') {
    // jSquash's default URLs are unused: codecs.ts supplies the modules.
    // Bundlers still look for those four files next to the worker.
    code = code.replace(/new URL\("(mozjpeg_dec|squoosh_png_bg|webp_dec|webp_enc_simd)\.wasm",import.meta.url\)/g, 'new URL(import.meta.url)')
    if (code.includes('node:')) throw new Error('The browser worker imports a Node module')
  }
  if (code.includes('../dist/')) throw new Error(`${name} looks for a file in ../dist/`)
  writeFileSync(dist + name, code)
}
copyFileSync(join(root, '../astro/src/Bloddie.astro'), `${dist}Bloddie.astro`)
copyFileSync(join(root, '../vite/types.d.ts'), `${dist}types.d.ts`)
declare(root, dist, { vite: 'vite/src/index', rspack: 'rspack/src/index', esbuild: 'esbuild/src/index', bun: 'esbuild/src/bun', astro: 'astro/src/index', markup: 'core/src/markup', optimize: 'core/src/optimize', 'optimize.browser': 'core/src/browser' })

const files = readdirSync(dist, { recursive: true, encoding: 'utf8' }).map((name) => basename(name))
for (const name of ['precompile.wasm', 'rive-compile.wasm', 'clock.wasm', 'encoder.js', 'page.js', 'still.css', 'worker.js']) if (!files.includes(name)) throw new Error(`${name} is missing: run pnpm build:plugins`)

// Only Node opens AVIF. Workers need both compilers as ordinary wasm modules.
const avif = `${dist}encode/avif.wasm`
writeFileSync(`${avif}.br`, brotliCompressSync(readFileSync(avif)))
rmSync(avif)
