/**
 * Packs what the builds have made as npm gets it: `dist/bloddie-VERSION.tgz`. The folder it is made of stays next to it. Publishes nothing, and nobody can by
 * accident, as `private` stays in: take it out of packages/player/package.json to publish, and name the `repository` there, for the links in the README.
 *
 * The README is the one of the repository. npm has nothing next to it, so its pictures come from the package itself, by way of a CDN, and its links go to the repository.
 */
import { spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { folder } from '../core/adapter.ts'

const root = folder(import.meta.url)
const player = join(root, '../player/')
/** Bytes, packed and unpacked. What is larger has something in it that should not be. */
const LIMITS = [4_100_000, 10_600_000] as const

export function pack() {
  const dist = join(root, 'dist/')
  const into = join(dist, 'package/')
  rmSync(dist, { recursive: true, force: true })
  mkdirSync(into, { recursive: true })
  cpSync(join(player, 'dist'), join(into, 'dist'), { recursive: true, filter: (path) => !/engine\.whole\.wasm$|\.map$|\.test\.js$/.test(path) })

  const { scripts, devDependencies, files, ...given } = JSON.parse(readFileSync(join(player, 'package.json'), 'utf8'))
  writeFileSync(join(into, 'package.json'), JSON.stringify(given, null, 2) + '\n')
  copyFileSync(join(root, '../../LICENSE'), join(into, 'LICENSE'))
  const line = '='.repeat(100)
  const encoders = readFileSync(join(root, '../core/src/encoder.LICENSES.txt'), 'utf8')
  writeFileSync(join(into, 'THIRD-PARTY-LICENSES.txt'), `${readFileSync(join(root, 'THIRD-PARTY.txt'), 'utf8').trimEnd()}\n\n${line}\n3. plugins/encode\n${line}\n\n${encoders}`)
  const home = (given.repository?.url ?? given.repository)?.replace(/^git\+|\.git$/g, '')
  if (!home) console.warn('No `repository` in packages/player/package.json: the README has no links to the documentation.')
  const readme = readFileSync(join(root, '../../README.md'), 'utf8'), cdn = `https://cdn.jsdelivr.net/npm/bloddie@${given.version}/`
  for (const [url] of readme.matchAll(/https:\/\/cdn\.jsdelivr\.net\/npm\/bloddie[^/]*\//g)) if (url !== cdn) throw new Error(`README.md says ${url} and should say ${cdn}`)
  const here = (path: string) => { if (!existsSync(join(root, '../..', path.replace(/#.*/, '')))) throw new Error(`README.md names ${path}, which does not exist`) }
  writeFileSync(join(into, 'README.md'), readme
    .replace(/(<img src=")(?!https:)([^"]+)/g, (_, before, path) => {
      here(path)
      cpSync(join(root, '../..', path), join(into, path))
      return `${before}${cdn}${path}`
    })
    .replace(/\[([^\]]*)\]\((?!https:|#)([^)]+)\)/g, (_, text, path) => (here(path), home ? `[${text}](${home}/blob/main/${path})` : text)))

  // Whatever a package says that nobody else can find, or that says too much about this machine.
  const found = (check: (path: string) => boolean) => (readdirSync(into, { recursive: true, encoding: 'utf8' }) as string[]).filter((path) => statSync(join(into, path)).isFile() && check(path))
  const private_ = ['@bloddie/', homedir(), join(root, '../..')]
  const telling = found((path) => private_.some((each) => readFileSync(join(into, path), 'latin1').includes(each)))
  if (telling.length) throw new Error(`Private names or paths in ${telling.join(', ')}`)
  for (const each of Object.values(given.exports).flatMap((it) => (typeof it === 'string' ? it : Object.values(it as object))))
    if (!each.includes('*') && !existsSync(join(into, each))) throw new Error(`${each} is in \`exports\` and does not exist`)

  const { status, stdout, stderr } = spawnSync('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', '..'], { cwd: into, encoding: 'utf8', shell: process.platform === 'win32' })
  if (status) throw new Error(stderr)
  const { filename, size, unpackedSize, entryCount } = [JSON.parse(stdout)].flat().flatMap((it) => (it.filename ? it : Object.values(it)))[0] as { filename: string; size: number; unpackedSize: number; entryCount: number }
  console.log(`${filename}: ${(size / 1e6).toFixed(2)} MB, ${(unpackedSize / 1e6).toFixed(2)} MB unpacked, ${entryCount} files`)
  if (size > LIMITS[0] || unpackedSize > LIMITS[1]) throw new Error(`More than ${LIMITS.map((it) => it / 1e6).join(' and ')} MB`)
  return join(dist, filename)
}

if (import.meta.main) pack()
