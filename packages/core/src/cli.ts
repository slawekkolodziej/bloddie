#!/usr/bin/env node
/** `npx bloddie optimize`: files, folders and URLs become smaller files. */
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'
import { parseArgs } from 'node:util'
import { gzipSync } from 'node:zlib'
import type { Attributes } from './elements.ts'
import { isRiv } from './attributes.ts'
import { node } from './node.ts'
import { open } from './optimizer.ts'

const FORMATS = ['lottie', 'compiled', 'svg'] as const
type Format = (typeof FORMATS)[number]
/** Nobody waits for a page here, so this is only for files that would never end. */
const SECONDS = 60

const HELP = `Usage: npx bloddie optimize <file, folder or URL> [options]

  -o, --output <path>   Where to write the result: a file, or a folder for several files
  --format <format>     lottie    A smaller Lottie file for any player (default for Lottie)
                        compiled  A small binary file for the Bloddie player (default for .riv)
                        svg       The first frame as an image
  --artboard <name>     Which .riv artboard to play
  --state-machine <name> Which .lottie or .riv machine to play, or false for none
  --sound               Write the compiled soundtrack next to the animation
  -h, --help            Show this help

Examples:
  npx bloddie optimize hero.json
  npx bloddie optimize animations -o public --format compiled
`

const isUrl = (path: string) => /^https?:\/\//.test(path)
const isAnimation = (path: string) => /\.(json|lottie|riv)$/i.test(path) && !/\.min\.\w+$/.test(path)
/** What it takes over the network, as nearly every server packs JSON. */
const sizeOf = (data: Uint8Array) => Math.min(data.length, gzipSync(data, { level: 9 }).length)
const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`

/** Ends with a message about how it was called. */
function stop(message: string): never {
  console.error(`${message}\nRun "npx bloddie optimize --help" to see how to use it.`)
  process.exit(2)
}

async function read(path: string): Promise<Buffer> {
  if (!isUrl(path)) return readFile(path)
  const response = await fetch(path)
  if (!response.ok) throw new Error(`the server answered ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

/** The files that an argument means, with the names that they have below it. */
async function list(path: string): Promise<{ path: string; name: string }[]> {
  if (isUrl(path)) return [{ path, name: basename(decodeURIComponent(new URL(path).pathname)) || 'animation.json' }]
  const found = await stat(path).catch(() => stop(`"${path}" does not exist.`))
  if (!found.isDirectory()) return [{ path, name: basename(path) }]
  const all = await readdir(path, { recursive: true })
  return all.filter((name) => isAnimation(name) && !name.split(sep).includes('node_modules')).sort().map((name) => ({ path: join(path, name), name }))
}

interface Row {
  name: string
  before?: number
  after?: number
  note?: string
  failed?: boolean
}

/** One file in another format, with what is missing in it. */
async function make(source: Buffer, format: Format, load: (path: string) => Promise<Buffer>, attributes: Attributes) {
  const file = await open(node, source, Date.now() + SECONDS * 1000, load, attributes)
  if (format === 'lottie' && file.about.riv) throw new Error('Use --format compiled or svg for .riv files')
  if (format === 'lottie') return { data: await file.lottie(true), extension: file.extension, problem: file.problems.join('; ') }
  if (format === 'compiled') {
    const made = await file.compiled()
    if (!made.data) throw new Error(`not compiled: ${made.problem}`)
    return { data: made.data, extension: made.extension, score: made.score, problem: file.problems.join('; ') }
  }
  const { still, report } = await file.prepare('still', { loop: '' }, { inline: 0, most: Infinity })
  if (!still) throw new Error(/no still: (.*)/.exec(report)?.[1] ?? 'the first frame cannot be drawn')
  return { data: Buffer.from(still.svg), extension: '.svg', problem: '' }
}

async function one({ path, name }: { path: string; name: string }, format: Format | undefined, output: string | undefined, several: boolean, attributes: Attributes): Promise<Row> {
  let before: number | undefined
  try {
    const source = await read(path)
    before = sizeOf(source)
    const load = (file: string) => read(isUrl(path) ? new URL(file, path).href : join(dirname(path), file))
    format ??= isRiv(source) ? 'compiled' : 'lottie'
    const { data, extension, problem, score } = await make(source, format, load, attributes)
    const same = Buffer.compare(data, source) === 0
    const bare = (file: string) => file.slice(0, file.length - extname(file).length)
    // A new file next to the old one, unless somebody says where. A folder keeps its structure.
    const next = join(isUrl(path) ? '.' : dirname(path), `${bare(basename(name))}${format === 'lottie' ? '.min' : ''}${extension}`)
    const to = output === undefined ? next : several ? join(output, bare(name) + extension) : output
    // A compiled Lottie file under another name plays too, with a larger player than it needs.
    if (/^\.(acts|reel)-|-acts\.bin$/.test(extension) && !to.endsWith(extension)) throw new Error(`The player needs a file name ending in ${extension}`)
    if (resolve(to) === resolve(path)) throw new Error('the result would replace the original. Choose another path with -o')
    if (same && output === undefined) return { name, before, after: before, note: 'no images to make smaller. Try --format compiled' }
    await mkdir(dirname(to), { recursive: true })
    await writeFile(to, data)
    if (score) await writeFile(to + '.score', score)
    const src = relative('.', to)
    return { name, before, after: sizeOf(data) + (score ? sizeOf(Buffer.from(score)) : 0), note: [score ? `${src}#sound=${src}.score` : src, problem].filter(Boolean).join(', but ') }
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException
    return { name, before, note: code === 'ENOENT' ? 'the file does not exist' : message, failed: true }
  }
}

function table(rows: Row[]) {
  const saved = ({ before, after }: Row) => (after === undefined ? '' : `${Math.round((1 - after / before!) * 100)}%`)
  const done = rows.filter(({ after }) => after !== undefined)
  const sum = (key: 'before' | 'after') => done.reduce((sum, row) => sum + row[key]!, 0)
  const all = done.length > 1 ? [...rows, { name: `Total of ${done.length}`, before: sum('before'), after: sum('after') }] : rows
  const cells = [['File', 'Before', 'After', 'Saved', ''], ...all.map((row) => [row.name, row.before === undefined ? '' : kb(row.before), row.after === undefined ? '-' : kb(row.after), saved(row), row.note ?? ''])]
  const widths = cells[0]!.map((_, i) => Math.max(...cells.map((row) => row[i]!.length)))
  // Words of strangers must not reach a terminal as they are.
  return cells.map((row) => row.map((cell, i) => (i === 4 ? cell : i ? cell.padStart(widths[i]!) : cell.padEnd(widths[i]!))).join('  ').replace(/[\0-\x1f\x7f-\x9f]/g, ' ').trimEnd()).join('\n')
}

async function main() {
  let parsed
  try {
    parsed = parseArgs({ allowPositionals: true, options: { output: { type: 'string', short: 'o' }, format: { type: 'string' }, artboard: { type: 'string' }, 'state-machine': { type: 'string' }, sound: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } })
  } catch (error) {
    stop((error as Error).message)
  }
  const { values: { output, format, help, sound, ...attributes }, positionals: [command, ...paths] } = parsed
  if (sound) Object.assign(attributes, { sound: '' })
  if (help || !command) return void console.log(HELP)
  if (command !== 'optimize') stop(`Unknown command "${command}".`)
  if (!paths.length) stop('Which file should be optimized?')
  if (format !== undefined && !FORMATS.includes(format as Format)) stop(`"${format}" is not a format. Use one of: ${FORMATS.join(', ')}.`)
  const files = (await Promise.all(paths.map(list))).flat()
  if (!files.length) stop('There are no .json, .lottie or .riv files.')
  const folder = output !== undefined && (files.length > 1 || paths.some((path) => !isUrl(path) && !isAnimation(path)) || /[\\/]$/.test(output) || (await stat(output).then((it) => it.isDirectory(), () => false)))
  const rows: Row[] = []
  let next = 0
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let at; (at = next++) < files.length; ) rows[at] = await one(files[at]!, format as Format | undefined, output, folder, attributes)
  }))
  console.log(`${table(rows)}\n\nSizes are after gzip, as most servers send them.`)
  if (rows.some(({ failed }) => failed)) process.exitCode = 1
}

await main()
