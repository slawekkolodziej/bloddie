/** Looks into every file once, on all cores, and writes what the viewer searches and sorts by. */
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { extname, join } from 'node:path'
import { isMainThread, parentPort, Worker } from 'node:worker_threads'
import { gzipSync } from 'node:zlib'
import { beside, imagesOf, isInside } from '../server/corpus.ts'
import { read } from '../server/archive.ts'
import { look } from '../server/features.ts'
import type { FileInfo } from '../server/files.ts'
import { CORPUS, fileOf, INDEX, LISTS, MADE } from '../server/paths.ts'
import { read as readRive, refusal } from '../server/rive.ts'

type Known = Pick<FileInfo, 'path' | 'url' | 'member' | 'category' | 'exporter' | 'platform' | 'licence' | 'batch' | 'holdout'>

/** Older folders, which are not in the list. */
const FOLDERS: Record<string, string> = {
  android: 'https://github.com/airbnb/lottie-android', lottiefiles: 'https://github.com/LottieFiles/test-files', skottie: 'https://skia.googlesource.com/skia', web: 'https://github.com/airbnb/lottie-web',
}

if (isMainThread) await main()
else parentPort!.on('message', (it: Known) => parentPort!.postMessage(describe(it)))

async function main() {
  const started = Date.now()
  const wanted = LISTS.flatMap(listed)
  const there = wanted.filter(({ path }) => existsSync(fileOf(path)))
  const all = [...own(), ...there, ...older()]
  if (there.length < wanted.length) console.log(`${wanted.length - there.length} of ${wanted.length} listed files are not in corpus/. To download them, run scripts/fetch-corpus.sh. For a small part, add --sample 200`)
  const files: FileInfo[] = []
  let next = 0
  await Promise.all(Array.from({ length: Math.min(16, availableParallelism()) }, () => new Promise<void>((done, failed) => {
    let worker: Worker
    let current: Known | undefined
    const start = () => {
      worker = new Worker(new URL(import.meta.url), { resourceLimits: { maxOldGenerationSizeMb: 4096 } })
      worker.on('message', (it: FileInfo) => {
        files.push(it)
        give()
      })
      // One file that is too much for a thread must not end this.
      worker.on('error', (error) => {
        if (!current) return failed(error)
        files.push(broken(current, error.message))
        start()
        give()
      })
    }
    const give = () => {
      current = all[next++]
      if (current) return worker.postMessage(current)
      void worker.terminate().then(() => done())
    }
    start()
    give()
  })))
  files.sort((a, b) => (a.path < b.path ? -1 : 1))
  mkdirSync(INDEX, { recursive: true })
  const target = join(INDEX, 'files.json')
  writeFileSync(`${target}.new`, JSON.stringify(files))
  renameSync(`${target}.new`, target)
  const count = (test: (it: FileInfo) => unknown) => files.filter(test).length
  console.log(`${files.length} files in ${((Date.now() - started) / 1000).toFixed(1)} s, ${count((it) => it.holdout)} of them held out, ${count((it) => it.error)} cannot be read`)
}

function listed(list: string): Known[] {
  const [head, ...lines] = readFileSync(list, 'utf8').trimEnd().split('\n')
  const names = head!.split('\t')
  return lines.map((line) => Object.fromEntries(line.split('\t').map((cell, i) => [names[i]!, cell])) as Record<string, string>)
    .filter(({ kind }) => kind !== 'image')
    .map((it) => ({
      path: it.path!, url: it.url!, member: it.member ?? '', category: it.category ?? 'rive', exporter: it.exporter || (it.category ? 'unknown' : 'rive'), platform: it.platform ?? '', licence: it.licence!, batch: it.batch ?? '', holdout: !!it.holdout,
    }))
}

function own(): Known[] {
  return readdirSync(MADE).filter((name) => /^[^.]+\.json$/.test(name))
    .map((name) => ({ path: `made/${name}`, url: '', member: '', category: 'made', exporter: 'unknown', platform: '', licence: 'MIT', batch: '', holdout: false }))
}

function older(): Known[] {
  return Object.entries(FOLDERS).filter(([folder]) => existsSync(join(CORPUS, folder))).flatMap(([folder, url]) =>
    (readdirSync(join(CORPUS, folder), { recursive: true }) as string[])
      .filter((path) => ['.json', '.lottie', '.tgs', '.zip'].includes(extname(path)) && !path.endsWith('-meta.json'))
      .map((path) => ({ path: join(folder, path), url, member: '', category: `tests-${folder}`, exporter: 'unknown', platform: '', licence: '', batch: '', holdout: false })))
}

function base(it: Known): FileInfo {
  return {
    ...it, site: siteOf(it.url),
    bytes: 0, gzip: 0, images: 0, imageBytes: 0, missing: [], beside: [], width: 0, height: 0, rate: 0, first: 0, last: 0, layers: 0, version: '', fonts: [], tags: [],
  }
}

const broken = (it: Known, why: string): FileInfo => ({ ...base(it), error: why.slice(0, 200), tags: ['broken'] })

function describe(it: Known): FileInfo {
  const info = base(it)
  try {
    const bytes = readFileSync(fileOf(it.path))
    info.bytes = bytes.length
    info.gzip = gzipSync(bytes).length
    if (it.path.endsWith('.riv')) return describeRive(info, bytes)
    const { lottie, extras } = read(bytes)
    const number = (n: unknown) => (Number.isFinite(n) ? (n as number) : 0)
    Object.assign(info, { width: number(lottie.w), height: number(lottie.h), rate: number(lottie.fr), first: number(lottie.ip), last: number(lottie.op), version: typeof lottie.v === 'string' ? lottie.v.slice(0, 20) : '' })
    const { tags, layers, fonts } = look(lottie)
    Object.assign(info, { layers, fonts, tags: [...tags, ...extras] })
    for (const asset of imagesOf(lottie)) {
      const inside = isInside(asset)
      // Sounds are assets, too.
      if (/^data:audio|\.(mp3|wav|ogg|aac|m4a)$/i.test(inside ? asset.p.slice(0, 20) : asset.p)) continue
      info.images++
      if (inside) {
        info.imageBytes += Math.round((asset.p.length * 3) / 4)
        continue
      }
      const file = beside(it.path, `${asset.u ?? ''}${asset.p}`)
      if (!file) {
        if (info.missing.length < 20) info.missing.push(`${asset.u ?? ''}${asset.p}`.slice(0, 200) || '(no name)')
        continue
      }
      const { size } = statSync(fileOf(file))
      info.beside.push(file)
      info.imageBytes += size
      info.bytes += size
      info.gzip += size
    }
    if (info.missing.length) info.tags.push('missing-images')
    if (!(info.width > 0 && info.height > 0)) throw new Error('it has no size')
    if (!(info.last > info.first)) throw new Error('it has no length')
    if (!Array.isArray(lottie.layers)) throw new Error('it has no layers')
  } catch (error) {
    info.error = (error as Error).message.slice(0, 200)
    info.tags.push('broken')
  }
  return info
}

function describeRive(info: FileInfo, bytes: Buffer): FileInfo {
  const { version, width, height, objects, tags, machine, clip } = readRive(bytes)
  // What goes backwards has the same length.
  Object.assign(info, { version, width, height, layers: objects, tags, machine, clip: clip?.name, rate: (clip?.rate ?? 0) * Math.abs(clip?.speed || 1), first: clip?.first ?? 0, last: clip?.last ?? 0 })
  try {
    info.refused = refusal(bytes)
  } catch (error) {
    info.refused = `its compiler has failed: ${(error as Error).message.slice(0, 200)}`
  }
  if (info.refused) info.tags.push('not-in-bloddie')
  if (!(width > 0 && height > 0)) throw new Error('it has no size')
  return info
}

function siteOf(url: string): string {
  if (!URL.canParse(url)) return ''
  const { host, pathname } = new URL(url)
  const parts = pathname.split('/').filter(Boolean)
  if (host === 'raw.githubusercontent.com' || host === 'github.com') return `github.com/${parts.slice(0, 2).join('/')}`
  if (host === 'registry.npmjs.org') return `npm/${parts.slice(0, parts[0]?.startsWith('@') ? 2 : 1).join('/')}`
  return host.replace(/^www\./, '')
}
