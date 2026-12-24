/** Bundles the player into dist/ and says how large it is. */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, gzipSync } from 'node:zlib'
import { build } from 'esbuild'

const names = ['draw', 'worker', 'index']
await build({
  absWorkingDir: fileURLToPath(new URL('.', import.meta.url)),
  entryPoints: names.map((name) => `src/${name}.ts`),
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  outdir: 'dist',
  logLevel: 'warning',
  external: ['./worker.js'],
})
for (const name of names) {
  const data = readFileSync(new URL(`dist/${name}.js`, import.meta.url))
  console.log(`${name}.js  ${data.length} bytes, ${gzipSync(data, { level: 9 }).length} gzip, ${brotliCompressSync(data).length} brotli`)
}
