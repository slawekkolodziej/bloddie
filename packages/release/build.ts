/**
 * Builds the plugins for all bundlers into the package of the player, into a folder of their own: dist/plugins/. What they share is there once, and with it
 * what packages/core and packages/tiny have built.
 */
import { copyFileSync, cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { basename, join } from 'node:path'
import { build } from 'esbuild'
import { declare, folder } from '../core/adapter.ts'

const root = folder(import.meta.url)
const dist = join(root, '../player/dist/plugins/')
const made = join(root, '../core/dist/')
rmSync(dist, { recursive: true, force: true })
// Not those that show single frames to tests. The licenses are with all others.
cpSync(made, dist, { recursive: true, filter: (path) => !/\.test\.js$|LICENSES\.txt$/.test(path) })

/** What decides how files come out, for the names of those that a service keeps. */
const version = ['core/dist/precompile.wasm', ...['png', 'jpeg', 'unwebp', 'webp'].map((name) => `core/dist/encode/${name}.wasm`), ...['optimizer', 'convert', 'codecs', 'images', 'beside', 'isolate'].map((name) => `core/src/${name}.ts`), 'tiny/parts.ts']
  .reduce((hash, name) => hash.update(readFileSync(join(root, '..', name))), createHash('sha256')).digest('hex').slice(0, 12)
const define = { BLODDIE_VERSION: JSON.stringify(version) }

await build({
  absWorkingDir: root, bundle: true, format: 'esm', target: 'es2022', platform: 'node', splitting: true, logLevel: 'warning', outdir: dist, external: ['astro', 'virtual:*'], define,
  entryPoints: {
    vite: '../vite/src/index.ts',
    rspack: '../rspack/src/index.ts', loader: '../rspack/src/loader.ts', app: '../rspack/src/app.ts',
    astro: '../astro/src/index.ts', render: '../astro/src/render.ts', check: '../astro/src/check.ts',
    markup: '../core/src/markup.ts', optimize: '../core/src/optimize.ts', cli: '../core/src/cli.ts',
  },
})
// Without files and threads, for Cloudflare. Their tools make modules of the wasm that it imports.
await build({ absWorkingDir: root, bundle: true, format: 'esm', target: 'es2022', logLevel: 'warning', outdir: dist, external: ['node:*', 'module', '*.wasm'], define, minify: true, entryPoints: { 'optimize.workerd': '../core/src/workerd.ts' } })
// From a source those files are in dist/ of its package. Here they are next to it.
for (const name of readdirSync(dist).filter((name) => name.endsWith('.js'))) {
  const code = readFileSync(dist + name, 'utf8').replace(/((?:new URL\(|from)\s*["'`])\.\.\/dist\//g, '$1./')
  if (code.includes('../dist/')) throw new Error(`${name} looks for a file in ../dist/`)
  writeFileSync(dist + name, code)
}
copyFileSync(join(root, '../astro/src/Bloddie.astro'), `${dist}Bloddie.astro`)
copyFileSync(join(root, '../vite/types.d.ts'), `${dist}types.d.ts`)
declare(root, dist, { vite: 'vite/src/index', rspack: 'rspack/src/index', astro: 'astro/src/index', markup: 'core/src/markup', optimize: 'core/src/optimize' })

const files = readdirSync(dist, { recursive: true, encoding: 'utf8' }).map((name) => basename(name))
for (const name of ['precompile.wasm', 'encoder.js', 'page.js', 'still.css', 'worker.js']) if (!files.includes(name)) throw new Error(`${name} is missing: run pnpm build:plugins`)
