/**
 * Bun's development server watches only files that it reads itself, and lets no plugin name others. So there an animation
 * is imported as a file of its own that stands for it, and that is written again whenever the animation is.
 */
import { mkdirSync, mkdtempSync, rmSync, watchFile, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

export type Stands = ReturnType<typeof stands>

export function stands() {
  const all = new Map<string, string>()
  let folder: string | undefined
  return {
    /** What to import for `id`, the path and query of an animation. */
    for(id: string) {
      for (const [stand, known] of all) if (known === id) return stand
      if (!folder) {
        // Not in node_modules, where Bun does not look for changes.
        folder = mkdtempSync(join(tmpdir(), 'bloddie-'))
        process.once('exit', () => rmSync(folder!, { recursive: true, force: true }))
      }
      const [path] = id.split('?') as [string]
      const at = join(folder, `${all.size}`, `${basename(path)}.js`)
      const put = () => writeFileSync(at, `// ${Date.now()}`)
      mkdirSync(join(at, '..'))
      put()
      if (process.env.NODE_ENV !== 'production') watchFile(path, { interval: 300, persistent: false }, put)
      all.set(at, id)
      return at
    },
    /** Which one a file stands for. */
    of: (path: string) => all.get(path),
  }
}
