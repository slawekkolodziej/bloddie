/** A process that builds one page after the other with Bloddie's plugin for Vite. compile.ts ends it if a file takes too long. */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, join, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'
import { build, type Logger, type Rolldown } from 'vite'
import { beside, imagesOf, isInside } from './corpus.ts'
import { fileOf, PLAYER } from './paths.ts'
import type { Made, Way } from './files.ts'

export interface Job {
  path: string
  way: Way
  /** Which build of Bloddie. */
  bloddie: string
  /** Where the result goes. */
  to: string
}
export type Answer = { made: Omit<Made, 'url'> & { file_: string } } | { problem: string }

process.on('message', (job: Job) => {
  make(job).then((made): Answer => ({ made }), (error: Error): Answer => ({ problem: error.message })).then((answer) => process.send!(answer))
})
// Whoever asked is gone.
process.on('disconnect', () => process.exit())

async function make({ path, way, to }: Job) {
  if (path.endsWith('.riv')) return makeRiv(path, to)
  const root = mkdtempSync(join(tmpdir(), 'build-'))
  try {
    const name = `animation${extname(path)}`
    copy(path, join(root, name))
    const render = way === 'auto' ? '' : ` render="${way}"`
    writeFileSync(join(root, 'index.html'), `<!doctype html><meta charset="utf-8"><style>html,body,bloddie-player{display:block;margin:0;width:100%;height:100%;overflow:hidden}</style><bloddie-player src="./${name}" autoplay loop${render}></bloddie-player>`)
    const lines: string[] = []
    const { default: plugin } = await import(pathToFileURL(join(PLAYER, 'plugins/vite.js')).href)
    const { output } = (await build({
      root, base: './', configFile: false, envFile: false, publicDir: false, cacheDir: join(root, '.cache'), customLogger: listen(lines),
      plugins: [plugin()], build: { write: false, reportCompressedSize: false, modulePreload: false },
    })) as Rolldown.RolldownOutput
    const bytesOf = (it: (typeof output)[number]) => Buffer.from(it.type === 'chunk' ? it.code : it.source)
    const page = bytesOf(output.find(({ fileName }) => fileName === 'index.html')!).toString()
    const find = (url: string | undefined) => output.find(({ fileName }) => url && fileName === url.replace(/^\.\//, ''))
    const save = (file: string, data: Uint8Array) => {
      mkdirSync(dirname(join(to, file)), { recursive: true })
      writeFileSync(join(to, file), data)
      return file
    }
    const report = reportOf(lines, name)
    // It only looks at these two kinds, and leaves the others to the page.
    if (!/\.(json|lottie)$/.test(name)) return { kind: 'engine' as const, file_: save(name, readFileSync(join(root, name))), report: [`the plugin does not take ${extname(name)} files`], file: gzipSync(readFileSync(join(root, name))).length }
    const tag = /<bloddie-player\b[^>]*>/.exec(page)![0]
    if (/\sdata-css\b/.test(tag)) {
      const images = output.filter(({ fileName }) => fileName !== 'index.html')
      for (const it of images) save(it.fileName, bytesOf(it))
      const file = images.reduce((sum, it) => sum + bytesOf(it).length, gzipSync(page).length)
      return { kind: 'css' as const, file_: save('index.html', Buffer.from(page)), report, file, player: 0 }
    }
    const src = /\ssrc="([^"]*)"/.exec(tag)![1]!
    const inline = /^data:[^,]*;base64,(.*)$/.exec(src)
    const data = inline ? Buffer.from(inline[1]!, 'base64') : bytesOf(find(src)!)
    const script = /<script\b[^>]*\sdata-bloddie\b[^>]*>/.exec(page)?.[0]
    if (!script) return { kind: 'engine' as const, file_: save(name, data), report, file: gzipSync(data).length }
    const parts = ['src', 'data-worker-url', 'data-wasm-url'].map((it) => new RegExp(`\\s${it}="([^"]*)"`).exec(script)?.[1])
    const player = parts.reduce((sum, url) => sum + (find(url) ? gzipSync(bytesOf(find(url)!)).length : 0), 0)
    const hash = src.includes('#') ? src.slice(src.indexOf('#')) : ''
    return { kind: 'raster' as const, file_: save('animation.bin', data) + hash, report, file: data.length, player }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

/** What a server makes of a .riv file. The build makes the same of it, but its page brings scripts that only know this one. */
async function makeRiv(path: string, to: string) {
  const { optimize } = await import(pathToFileURL(join(PLAYER, 'plugins/optimize.js')).href)
  const { markup } = await import(pathToFileURL(join(PLAYER, 'plugins/markup.js')).href)
  const given = { autoplay: true }
  // compile.ts builds in `.KEY`, and gives that its name once it is done.
  const key = basename(to).slice(1)
  let bytes = 0
  const it = await optimize(readFileSync(fileOf(path)), {
    attributes: given, seconds: 80,
    put(name: string, data: Uint8Array) {
      bytes += data.length
      writeFileSync(join(to, basename(name)), data)
      return `/built/${key}/${basename(name)}`
    },
  })
  const page = markup(it, given)
  writeFileSync(join(to, 'index.html'), page)
  return { kind: 'riv' as const, file_: 'index.html', as: it.player as string, report: it.problem ? [it.problem as string] : [], file: bytes + gzipSync(page).length }
}

/** The file and the images it names, as far as those stay below it. */
function copy(path: string, target: string) {
  cpSync(fileOf(path), target)
  if (extname(path) !== '.json') return
  let lottie: unknown
  try {
    lottie = JSON.parse(readFileSync(target, 'utf8'))
  } catch {
    // The build says so in its own words.
    return
  }
  for (const asset of imagesOf(lottie)) {
    if (isInside(asset)) continue
    const source = `${asset.u ?? ''}${asset.p}`
    const image = beside(path, source)
    const place = join(dirname(target), source)
    if (image && place.startsWith(dirname(target) + sep)) cpSync(fileOf(image), place, { recursive: true })
  }
}

function listen(lines: string[]): Logger {
  const add = (text: string) => void lines.push(text)
  return { info: add, warn: add, warnOnce: add, error: add, clearScreen() {}, hasErrorLogged: () => false, hasWarned: false }
}

/** What the plugin says, without what everybody knows. */
const reportOf = (lines: string[], name: string) =>
  lines.flatMap((text) => text.replace(/\x1b\[[\d;]*m/g, '').split('\n'))
    .map((line) => line.trim())
    .filter((line) => line.startsWith(name))
    .map((line) => line.slice(name.length).replace(/^:/, '').trim())
