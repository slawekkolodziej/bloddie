/** Checks all links between the Markdown files of this repository, and from the code to them: whether the file is there, and the heading. `node scripts/check-links.ts` */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'

const root = join(import.meta.dirname, '..')
const files = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '*.md', '*.ts', '*.astro', '*.svelte', '*.blood'], { cwd: root, encoding: 'utf8' }).stdout.trim().split('\n').filter((file) => existsSync(join(root, file)))
const withoutCode = (text: string) => text.replace(/^ *```[^]*?^ *```/gm, '')

/** The anchors that GitHub gives to headings. */
const known = new Map<string, Set<string>>()
function anchorsOf(path: string) {
  let all = known.get(path)
  if (all) return all
  known.set(path, (all = new Set()))
  for (const [, title] of withoutCode(readFileSync(path, 'utf8')).matchAll(/^#+ (.*)$/gm)) {
    const name = title!.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-')
    let anchor = name
    for (let i = 1; all.has(anchor); i++) anchor = `${name}-${i}`
    all.add(anchor)
  }
  return all
}

let count = 0
const broken: string[] = []
for (const file of files) {
  const text = readFileSync(join(root, file), 'utf8')
  const links = file.endsWith('.md')
    ? [...withoutCode(text).matchAll(/\]\((?!\w+:)([^)\s]+)\)|\b(?:src|href)="(?!\w+:)([^"$]+\.\w+)"/g)].map(([, a, b]) => ({ to: a ?? b!, from: dirname(join(root, file)) }))
    : [...text.matchAll(/(?<![\w./-])((?:docs|packages)\/[\w./-]+\.md)(#[\w-]+)?/g)].map(([, path, anchor = '']) => ({ to: path + anchor, from: root }))
  for (const { to, from } of links) {
    count++
    const [path, anchor] = to.split('#') as [string, string?]
    let at = path ? join(from, path) : join(root, file)
    if (existsSync(at) && statSync(at).isDirectory() && existsSync(join(at, 'README.md'))) at = join(at, 'README.md')
    if (!existsSync(at)) broken.push(`${file}: ${to} does not exist`)
    else if (anchor && !anchorsOf(at).has(anchor)) broken.push(`${file}: ${relative(root, at)} has no heading for #${anchor}`)
  }
}
console.log(broken.length ? broken.join('\n') : `${count} links are fine`)
process.exit(broken.length ? 1 : 0)
