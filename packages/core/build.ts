/** Builds what all adapters bring along into dist/, next to precompile.wasm and the players for compiled files. The player has to be built before. */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'
import { css } from './src/styles.ts'

const dist = join(import.meta.dirname, 'dist')
await build({
  absWorkingDir: import.meta.dirname, bundle: true, format: 'esm', target: 'es2022', logLevel: 'warning', minify: true, entryPoints: { element: 'src/linked.ts' }, outdir: 'dist',
  // The class of the player without its definition: ours has to be the only one. It ends up in a folder of its own next to the player.
  define: { 'globalThis.customElements': 'undefined' },
  plugins: [{ name: 'player', setup: ({ onResolve }) => void onResolve({ filter: /^\.\/index\.js$/ }, () => ({ path: '../index.js', external: true })) }],
})
await build({ absWorkingDir: import.meta.dirname, bundle: true, format: 'esm', target: 'es2022', logLevel: 'warning', minify: true, entryPoints: ['src/strays.ts'], outdir: 'dist' })
writeFileSync(join(dist, 'still.css'), css)
await build({ absWorkingDir: import.meta.dirname, bundle: true, format: 'esm', target: 'es2022', platform: 'node', logLevel: 'warning', minify: true, entryPoints: ['src/worker.ts'], outdir: 'dist' })

// The thread that writes images, with the codecs of jSquash as they are. They get their wasm from us, so the URLs in them lead nowhere: webpack would look for the files.
const encode = join(dist, 'encode')
mkdirSync(encode, { recursive: true })
await build({ absWorkingDir: import.meta.dirname, bundle: true, format: 'esm', target: 'es2022', platform: 'node', logLevel: 'warning', minify: true, entryPoints: ['src/encoder.ts'], outdir: encode, define: { 'import.meta.url': '"file:///"' } })
const { resolve } = createRequire(import.meta.url)
for (const [name, path] of [['avif', 'avif/codec/enc/avif_enc'], ['webp', 'webp/codec/enc/webp_enc_simd'], ['unwebp', 'webp/codec/dec/webp_dec'], ['png', 'png/codec/pkg/squoosh_png_bg'], ['jpeg', 'jpeg/codec/dec/mozjpeg_dec']])
  copyFileSync(resolve(`@jsquash/${path}.wasm`), join(encode, `${name}.wasm`))
copyFileSync(join(import.meta.dirname, 'src/encoder.LICENSES.txt'), join(encode, 'LICENSES.txt'))

const size = gzipSync(readFileSync(join(dist, 'element.js')), { level: 9 }).length
// 1.4 KB of it are the class of the player, which a page then does not load again.
console.log(`element.js ${size} bytes gzip`)
if (size > 2600) process.exit(1)
