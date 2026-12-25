/** Builds what all adapters bring along into dist/, next to precompile.wasm and the players for compiled files. The player has to be built before. */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'
import { css } from './src/markup.ts'

const dist = join(import.meta.dirname, 'dist')
await build({
  absWorkingDir: import.meta.dirname, bundle: true, format: 'esm', target: 'es2022', logLevel: 'warning', minify: true, entryPoints: ['src/element.ts'], outdir: 'dist',
  // The class of the player without its definition: ours has to be the only one.
  define: { 'globalThis.customElements': 'undefined' },
  plugins: [{ name: 'player', setup: ({ onResolve }) => void onResolve({ filter: /^\.\/index\.js$/ }, () => ({ path: 'bloddie', external: true })) }],
})
writeFileSync(join(dist, 'still.css'), css)
await build({ absWorkingDir: import.meta.dirname, bundle: true, format: 'esm', target: 'es2022', platform: 'node', logLevel: 'warning', entryPoints: ['src/worker.ts'], outdir: 'dist' })

const size = gzipSync(readFileSync(join(dist, 'element.js')), { level: 9 }).length
// 1.4 KB of it are the class of the player, which a page then does not load again.
console.log(`element.js ${size} bytes gzip`)
if (size > 2200) process.exit(1)
