/** Bundles an adapter into its dist/, with what build.ts has made for all of them. */
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const made = fileURLToPath(new URL('./dist/', import.meta.url))

/** `root`: the folder of the adapter. `external`: what is there where it runs. */
export async function adapter(root: string, entries: string[], external: string[] = []) {
  const dist = join(root, 'dist/')
  rmSync(dist, { recursive: true, force: true })
  await build({
    absWorkingDir: root, bundle: true, format: 'esm', target: 'es2022', platform: 'node', splitting: true, logLevel: 'warning', outdir: 'dist', external,
    entryPoints: { ...Object.fromEntries(entries.map((name) => [name, `src/${name}.ts`])), markup: '../core/src/markup.ts' },
  })
  cpSync(made, dist, { recursive: true, filter: (path) => !path.endsWith('.test.js') })

  declare(root, dist, ['index', 'markup'])
}

/** Writes the types of some files into `dist`, and those they are made of. The rest is nobody's business. `root`: the folder of their package. `project`: what to compile there. */
export function declare(root: string, dist: string, names: string[], project = '.') {
  const types = mkdtempSync(join(tmpdir(), 'bloddie-types-'))
  try {
    const { status } = spawnSync('node_modules/.bin/tsc', ['-p', project, '--noEmit', 'false', '--declaration', '--emitDeclarationOnly', '--rootDir', '..', '--outDir', types], { cwd: root, stdio: 'inherit' })
    if (status) process.exit(status)
    const wanted = new Set(names.map((name) => [join(types, basename(root), 'src'), join(types, 'core/src')].map((from) => join(from, `${name}.d.ts`)).find((file) => existsSync(file))!))
    for (const file of wanted) {
      const text = readFileSync(file, 'utf8').replace(/(from|import\()\s*'(\.[^']*?)\.[jt]s'/g, (_, before, path) => {
        wanted.add(join(dirname(file), `${path}.d.ts`))
        return `${before === 'from' ? 'from ' : before}'./${basename(path)}.js'`
      })
      writeFileSync(join(dist, basename(file)), text)
    }
  } finally {
    rmSync(types, { recursive: true })
  }
}

export const folder = (url: string) => fileURLToPath(new URL('.', url))
