/** Bundles the plugin into dist/, next to what `pnpm build:precompile` has put there. The player has to be built before. */
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { build, type BuildOptions } from 'esbuild'

const root = fileURLToPath(new URL('.', import.meta.url))
const common: BuildOptions = { absWorkingDir: root, bundle: true, format: 'esm', target: 'es2022', logLevel: 'warning' }
await build({ ...common, platform: 'node', entryPoints: { index: 'src/plugin.ts', markup: 'src/markup.ts' }, outdir: 'dist' })
await build({
  ...common,
  minify: true,
  entryPoints: ['src/element.ts'],
  outdir: 'dist',
  // The class of the player without its definition: ours has to be the only one.
  define: { 'globalThis.customElements': 'undefined' },
  plugins: [{ name: 'player', setup: ({ onResolve }) => void onResolve({ filter: /^\.\/index\.js$/ }, () => ({ path: 'bloddie', external: true })) }],
})

const { css } = (await import('./dist/markup.js' as string)) as typeof import('./src/markup.ts')
writeFileSync(join(root, 'dist/still.css'), css)

const types = mkdtempSync(join(tmpdir(), 'bloddie-types-'))
try {
  const { status } = spawnSync('node_modules/.bin/tsc', ['-p', '.', '--noEmit', 'false', '--declaration', '--emitDeclarationOnly', '--rootDir', '..', '--outDir', types], { cwd: root, stdio: 'inherit' })
  if (status) process.exit(status)
  for (const [from, to] of [['plugin', 'index'], ['markup', 'markup'], ['prepare', 'prepare'], ['elements', 'elements']]) {
    copyFileSync(join(types, `vite/src/${from}.d.ts`), join(root, `dist/${to}.d.ts`))
    const file = join(root, `dist/${to}.d.ts`)
    writeFileSync(file, readFileSync(file, 'utf8').replace(/(from '\.\/[\w-]+)\.ts'/g, "$1.js'"))
  }
} finally {
  rmSync(types, { recursive: true })
}
const size = gzipSync(readFileSync(join(root, 'dist/element.js')), { level: 9 }).length
// 1.4 KB of it are the class of the player, which a page then does not load again.
console.log(`element.js ${size} bytes gzip`)
if (size > 2200) process.exit(1)
