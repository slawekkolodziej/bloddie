/** Builds the components into the package of the player, and fails when one outgrows its budget. */
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'
import { declare, folder } from '../core/adapter.ts'

const root = folder(import.meta.url)
const dist = fileURLToPath(new URL('../player/dist/', import.meta.url))
const names = ['component', 'engine', 'react', 'react.server', 'vue', 'svelte']
await build({
  absWorkingDir: root, bundle: true, format: 'esm', target: 'es2022', minify: true, outdir: dist, logLevel: 'warning',
  entryPoints: names.map((name) => `src/${name}.ts`),
  // They stay separate files that import each other, so nothing is shipped twice.
  external: ['./optimized.js', './Bloddie.svelte', ...names.map((name) => `./${name}.js`), 'react', 'vue', 'svelte'],
})
copyFileSync(new URL('src/Bloddie.svelte', import.meta.url), `${dist}Bloddie.svelte`)
// Frameworks with server components run it in browsers, too.
writeFileSync(`${dist}react.js`, `'use client'\n${readFileSync(`${dist}react.js`, 'utf8')}`)
// Not the tests: they need the plugins, which are built later.
declare(root, dist, Object.fromEntries(['react', 'vue', 'svelte'].map((name) => [name, `components/src/${name}`])), 'tsconfig.build.json')

const size = (...files: string[]) => gzipSync(Buffer.concat(files.map((file) => readFileSync(dist + file))), { level: 9 }).length
for (const [name, files, limit] of [['react', ['react.js'], 700], ['vue', ['vue.js'], 600], ['svelte', ['Bloddie.svelte'], 600], ['all of them', ['component.js'], 1850]] as const) {
  console.log(`${name.padEnd(12)} ${size(...files)} bytes gzip of ${limit}`)
  if (size(...files) > limit) process.exit(1)
}
