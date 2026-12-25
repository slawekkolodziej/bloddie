/** Bundles an adapter into its dist/, with what `pnpm build:vite` has made for all of them. */
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const made = new URL('../vite/dist/', import.meta.url)

/** `root`: the folder of the adapter. `external`: what is there where it runs. */
export async function adapter(root: string, entries: string[], external: string[] = []) {
  const dist = join(root, 'dist/')
  rmSync(dist, { recursive: true, force: true })
  await build({
    absWorkingDir: root, bundle: true, format: 'esm', target: 'es2022', platform: 'node', splitting: true, logLevel: 'warning', outdir: 'dist', external,
    entryPoints: { ...Object.fromEntries(entries.map((name) => [name, `src/${name}.ts`])), markup: '../vite/src/markup.ts' },
  })
  for (const name of ['element.js', 'still.css', 'precompile.wasm']) copyFileSync(new URL(name, made), dist + name)

  const types = mkdtempSync(join(tmpdir(), 'bloddie-types-'))
  try {
    const { status } = spawnSync('node_modules/.bin/tsc', ['-p', '.', '--noEmit', 'false', '--declaration', '--emitDeclarationOnly', '--rootDir', '..', '--outDir', types], { cwd: root, stdio: 'inherit' })
    if (status) process.exit(status)
    const from = join(types, basename(root), 'src')
    const files = [...readdirSync(from).map((name) => join(from, name)), join(types, 'core/src/choice.d.ts'), ...['prepare', 'convert', 'elements', 'markup'].map((name) => join(types, `vite/src/${name}.d.ts`))]
    mkdirSync(dist, { recursive: true })
    // Only what the public ones are made of: the rest is nobody's business.
    const wanted = new Set(['index', 'markup'])
    const texts = new Map(files.map((file) => [basename(file, '.d.ts'), readFileSync(file, 'utf8').replace(/(from|import\()\s*'\.[^']*?([\w-]+)\.ts'/g, "$1 './$2.js'").replace("import( '", "import('")]))
    for (const name of wanted) {
      const text = texts.get(name)!
      writeFileSync(`${dist}${name}.d.ts`, text)
      for (const [, other] of text.matchAll(/'\.\/([\w-]+)\.js'/g)) wanted.add(other!)
    }
  } finally {
    rmSync(types, { recursive: true })
  }
}

export const folder = (url: string) => fileURLToPath(new URL('.', url))
