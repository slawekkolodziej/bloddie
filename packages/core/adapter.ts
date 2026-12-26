/** Writes the types of what other packages build into that of the player. */
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Writes the types of some modules into `dist`, and those they are made of. The rest is nobody's business. `root`: the folder of their package. `names`: what
 * they are called there, and where they are below `packages/`. `project`: what to compile.
 */
export function declare(root: string, dist: string, names: Record<string, string>, project = '.') {
  const types = mkdtempSync(join(tmpdir(), 'bloddie-types-'))
  try {
    const { status } = spawnSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', project, '--noEmit', 'false', '--declaration', '--emitDeclarationOnly', '--rootDir', '..', '--outDir', types], { cwd: root, stdio: 'inherit' })
    if (status) process.exit(status)
    const wanted = new Map(Object.entries(names).map(([name, path]) => [join(types, `${path}.d.ts`), name]))
    for (const [file, name] of wanted) {
      const text = readFileSync(file, 'utf8').replace(/(from|import\()\s*["'](\.[^"']*?)\.[jt]s["']/g, (_, before, path) => {
        const other = join(dirname(file), `${path}.d.ts`)
        const known = wanted.get(other) ?? basename(path)
        if (!wanted.has(other) && [...wanted.values()].includes(known)) throw new Error(`Two files with types are called ${known}`)
        wanted.set(other, known)
        return `${before === 'from' ? 'from ' : before}'./${known}.js'`
      })
      writeFileSync(join(dist, `${name}.d.ts`), text)
    }
  } finally {
    rmSync(types, { recursive: true })
  }
}

export const folder = (url: string) => fileURLToPath(new URL('.', url))
