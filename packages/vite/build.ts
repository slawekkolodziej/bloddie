/** Bundles the plugin into dist/, next to what `pnpm build:compiler` and the player's build have put there. */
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
await build({ ...common, minify: true, entryPoints: ['src/client.ts'], external: ['./element.js'], outdir: 'dist/runtime' })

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
const client = gzipSync(readFileSync(join(root, 'dist/runtime/client.js')), { level: 9 }).length
console.log(`client.js ${client} bytes gzip`)
if (client > 400) process.exit(1)
