/** Bundles the plugin into dist/, with what `pnpm build:vite` has made for all of them. */
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = fileURLToPath(new URL('.', import.meta.url))
const dist = root + 'dist/'
rmSync(dist, { recursive: true, force: true })
await build({
  absWorkingDir: root, bundle: true, format: 'esm', target: 'es2022', platform: 'node', splitting: true, logLevel: 'warning', outdir: 'dist',
  entryPoints: { index: 'src/index.ts', loader: 'src/loader.ts', markup: '../vite/src/markup.ts' },
})
for (const name of ['element.js', 'precompile.wasm', 'markup.d.ts', 'elements.d.ts']) copyFileSync(new URL(`../vite/dist/${name}`, import.meta.url), dist + name)

const types = mkdtempSync(join(tmpdir(), 'bloddie-types-'))
try {
  const { status } = spawnSync('node_modules/.bin/tsc', ['-p', '.', '--noEmit', 'false', '--declaration', '--emitDeclarationOnly', '--rootDir', '..', '--outDir', types], { cwd: root, stdio: 'inherit' })
  if (status) process.exit(status)
  // Only what the options are made of: the rest of the core is nobody's business.
  for (const [from, to] of [['rspack/src/index', 'index'], ['core/src/choice', 'choice'], ['vite/src/prepare', 'prepare'], ['vite/src/convert', 'convert']]) {
    const text = readFileSync(join(types, `${from}.d.ts`), 'utf8')
    writeFileSync(`${dist}${to}.d.ts`, text.replace(/from '[^']*\/([\w-]+)\.ts'/g, "from './$1.js'"))
  }
} finally {
  rmSync(types, { recursive: true })
}
