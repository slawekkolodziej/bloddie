/**
 * Packs what the builds have made as npm gets it: `dist/bloddie-VERSION.tgz`. The folder it is made of stays next to it. packages/player/.npmignore says what
 * stays out. Publishes nothing. `private` is missing only in the packed file, so nobody can publish packages/player itself by accident.
 *
 * The README is the one of the repository. npm has nothing next to it, so its pictures and links go to the repository.
 */
import { spawnSync } from 'node:child_process'
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { brotliCompressSync } from 'node:zlib'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { folder } from '../core/adapter.ts'

const root = folder(import.meta.url)
const player = join(root, '../player/')
/** Bytes, packed and unpacked. What is larger has something in it that should not be. The base and its patches are 0.33 MB of the first, and the
 * players for compiled files with a state machine 0.03 MB (docs/decisions/0013-compiled-state-machines.md). */
const LIMITS = [5_100_000, 12_100_000] as const

export function pack() {
  const dist = join(root, 'dist/')
  const into = join(dist, 'package/')
  rmSync(dist, { recursive: true, force: true })
  mkdirSync(into, { recursive: true })
  cpSync(join(player, 'dist'), join(into, 'dist'), { recursive: true })
  // Only the Node plugins read these variants. Compress their shared code once.
  const riv = join(into, 'dist/plugins/riv')
  const variants = readdirSync(riv).filter(name => name.endsWith('-core.wasm'))
  const parts = variants.map(name => readFileSync(join(riv, name)))
  const index = JSON.stringify(variants.map((name, i) => [name, parts[i]!.length]))
  writeFileSync(join(riv, 'core.br'), brotliCompressSync(Buffer.concat([Buffer.from(index + '\n'), ...parts])))
  for (const name of variants) rmSync(join(riv, name))
  copyFileSync(join(player, '.npmignore'), join(into, '.npmignore'))

  const { scripts, devDependencies, private: _, ...given } = JSON.parse(readFileSync(join(player, 'package.json'), 'utf8'))
  writeFileSync(join(into, 'package.json'), JSON.stringify(given, null, 2) + '\n')
  copyFileSync(join(root, '../../LICENSE'), join(into, 'LICENSE'))
  const line = '='.repeat(100)
  const encoders = readFileSync(join(root, '../core/src/encoder.LICENSES.txt'), 'utf8')
  writeFileSync(join(into, 'THIRD-PARTY-LICENSES.txt'), `${readFileSync(join(root, 'THIRD-PARTY.txt'), 'utf8').trimEnd()}\n\n${line}\n3. plugins/encode\n${line}\n\n${encoders}`)
  const home = given.repository.url.replace(/^git\+|\.git$/g, '')
  const readme = readFileSync(join(root, '../../README.md'), 'utf8'), cdn = `https://cdn.jsdelivr.net/npm/bloddie@${given.version}/`
  for (const [url] of readme.matchAll(/https:\/\/cdn\.jsdelivr\.net\/npm\/bloddie[^/]*\//g)) if (url !== cdn) throw new Error(`README.md says ${url} and should say ${cdn}`)
  const here = (path: string) => { if (!existsSync(join(root, '../..', path.replace(/#.*/, '')))) throw new Error(`README.md names ${path}, which does not exist`) }
  writeFileSync(join(into, 'README.md'), readme
    .replace(/(<img src=")(?!https:)([^"]+)/g, (_, before, path) => {
      here(path)
      return `${before}${home}/raw/main/${path}`
    })
    .replace(/\[([^\]]*)\]\((?!https:|#)([^)]+)\)/g, (_, text, path) => (here(path), `[${text}](${home}/blob/main/${path})`)))

  const { status, stdout, stderr } = spawnSync('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', '..'], { cwd: into, encoding: 'utf8', shell: process.platform === 'win32' })
  if (status) throw new Error(stderr)
  const { filename, size, unpackedSize, files } = [JSON.parse(stdout)].flat().flatMap((it) => (it.filename ? it : Object.values(it)))[0] as { filename: string; size: number; unpackedSize: number; files: { path: string }[] }
  console.log(`${filename}: ${(size / 1e6).toFixed(2)} MB, ${(unpackedSize / 1e6).toFixed(2)} MB unpacked, ${files.length} files`)
  const packed = files.map(({ path }) => path)
  // Whatever a package says that nobody else can find, or that says too much about this machine.
  const private_ = ['@bloddie/', homedir(), join(root, '../..')]
  const telling = packed.filter((path) => private_.some((each) => readFileSync(join(into, path), 'latin1').includes(each)))
  if (telling.length) throw new Error(`Private names or paths in ${telling.join(', ')}`)
  for (const each of Object.values(given.exports).flatMap((it) => (typeof it === 'string' ? it : Object.values(it as object))))
    if (!each.includes('*') && !packed.includes(each.slice(2))) throw new Error(`${each} is in \`exports\` and not in the package`)
  if (size > LIMITS[0] || unpackedSize > LIMITS[1]) throw new Error(`More than ${LIMITS.map((it) => it / 1e6).join(' and ')} MB`)
  return join(dist, filename)
}

if (import.meta.main) pack()
