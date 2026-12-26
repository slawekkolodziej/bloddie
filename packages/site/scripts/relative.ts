/**
 * Builds the site so that it works in whichever folder it is, and copies it there:
 *
 *     node scripts/relative.ts FOLDER
 *
 * Astro wants to know the folder. So it gets one that is easy to find again, and here all addresses become relative. All
 * pages are in the root, and all scripts in _astro.
 */
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const target = process.argv[2]
if (!target) throw new Error('Where to?')
const root = fileURLToPath(new URL('..', import.meta.url)), dist = join(root, 'dist'), HERE = '/some-folder/'
if (spawnSync('pnpm', ['exec', 'astro', 'build'], { cwd: root, env: { ...process.env, BASE: HERE }, stdio: 'inherit' }).status) process.exit(1)
for (const name of readdirSync(dist, { recursive: true, encoding: 'utf8' }).filter((it) => /\.(html|js|css)$/.test(it))) {
  const file = join(dist, name), text = readFileSync(file, 'utf8')
  // Scripts resolve theirs with `new URL(…, import.meta.url)`, but for names of files, and what Vite adds to load chunks ahead.
  const made = name.startsWith('_astro')
    ? text.replace(new RegExp(`(new URL\\(["'\`])${HERE}_astro/`, 'g'), '$1./')
      .replace(new RegExp(`(["'\`])${HERE}_astro/([\\w.-]+)\\1`, 'g'), 'new URL(`./$2`,import.meta.url).href')
      .replaceAll(`return\`${HERE}\`+`, 'return new URL(`..`,import.meta.url).href+')
    : text.replaceAll(HERE, './')
  if (made.includes(HERE.slice(0, -1))) throw new Error(`${name} still has an absolute address`)
  writeFileSync(file, made)
}
mkdirSync(target, { recursive: true })
for (const name of readdirSync(dist)) {
  // Those have a hash in their names. Pages that are open now still load some of the old ones when they need them.
  if (name !== '_astro') rmSync(join(target, name), { recursive: true, force: true })
  cpSync(join(dist, name), join(target, name), { recursive: true })
}
console.log(`copied to ${target}`)
