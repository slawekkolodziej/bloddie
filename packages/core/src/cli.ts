#!/usr/bin/env node
/** `npx bloddie optimize`: the function of optimize.ts for files, folders and URLs. */
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path'
import { parseArgs } from 'node:util'
import { gzipSync } from 'node:zlib'
import { createOptimizer, optimize, type Format } from './optimize.ts'
import { FORMATS } from './optimizer.ts'

const HELP = `Usage: npx bloddie optimize <file, folder or URL> [options]

  -o, --output <path>   Where to write the result: a file, or a folder for several files
  --format <format>     lottie    A smaller Lottie file for any player (default)
                        compiled  A small binary file for the Bloddie player
                        svg       The first frame as an image
  --serve <port>        Do not write files. Optimize the files of a folder on request:
                        http://localhost:<port>/?file=hero.json
  -h, --help            Show this help

Examples:
  npx bloddie optimize hero.json
  npx bloddie optimize animations -o public --format compiled
`

const isUrl = (path: string) => /^https?:\/\//.test(path)
const isAnimation = (path: string) => /\.(json|lottie)$/i.test(path) && !/\.min\.\w+$/.test(path)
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

async function one({ path, name }: { path: string; name: string }, format: Format, output: string | undefined, several: boolean): Promise<Row> {
  let before: number | undefined
  try {
    const source = await read(path)
    before = sizeOf(source)
    const load = (file: string) => read(isUrl(path) ? new URL(file, path).href : join(dirname(path), file))
    const { data, format: made, extension, problem } = await optimize(source, { format, load })
    if (made !== format) return { name, before, note: problem!, failed: true }
    const same = Buffer.compare(data, source) === 0
    const bare = (file: string) => file.slice(0, file.length - extname(file).length)
    // A new file next to the old one, unless somebody says where. A folder keeps its structure.
    const next = join(isUrl(path) ? '.' : dirname(path), `${bare(basename(name))}${format === 'lottie' ? '.min' : ''}${extension}`)
    const to = output === undefined ? next : several ? join(output, bare(name) + extension) : output
    if (resolve(to) === resolve(path)) throw new Error('the result would replace the original. Choose another path with -o')
    if (same && output === undefined) return { name, before, after: before, note: 'no images to make smaller. Try --format compiled' }
    await mkdir(dirname(to), { recursive: true })
    await writeFile(to, data)
    return { name, before, after: sizeOf(data), note: [relative('.', to), problem].filter(Boolean).join(', but ') }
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

/** The service for files of a folder, to try things out. */
function serve(folder: string, port: number) {
  const answer = createOptimizer({ load: (file) => readFile(join(folder, file)).catch(() => null) })
  createServer(async ({ url, method, headers }, response) => {
    const it = await answer(new Request(new URL(url!, 'http://localhost'), { method: method!, headers: { 'if-none-match': headers['if-none-match'] ?? '' } }))
    response.writeHead(it.status, Object.fromEntries(it.headers)).end(Buffer.from(await it.arrayBuffer()))
  })
    .on('error', (error) => stop(`Could not start: ${error.message}`))
    .listen(port, 'localhost', () => console.log(`Optimizing the files of ${folder} at http://localhost:${port}/?file=…`))
}

async function main() {
  let parsed
  try {
    parsed = parseArgs({ allowPositionals: true, options: { output: { type: 'string', short: 'o' }, format: { type: 'string', default: 'lottie' }, serve: { type: 'string' }, help: { type: 'boolean', short: 'h' } } })
  } catch (error) {
    stop((error as Error).message)
  }
  const { values: { output, format, serve: port, help }, positionals: [command, ...paths] } = parsed
  if (help || !command) return void console.log(HELP)
  if (command !== 'optimize') stop(`Unknown command "${command}".`)
  if (port !== undefined) {
    if (!/^\d+$/.test(port) || Number(port) > 65535) stop('--serve needs a port number, such as 3000.')
    return serve(paths[0] ?? '.', Number(port))
  }
  if (!paths.length) stop('Which file should be optimized?')
  if (!FORMATS.includes(format as Format)) stop(`"${format}" is not a format. Use one of: ${FORMATS.join(', ')}.`)
  const files = (await Promise.all(paths.map(list))).flat()
  if (!files.length) stop('There are no .json or .lottie files.')
  const folder = output !== undefined && (files.length > 1 || paths.some((path) => !isUrl(path) && !isAnimation(path)) || /[\\/]$/.test(output) || (await stat(output).then((it) => it.isDirectory(), () => false)))
  const rows: Row[] = []
  let next = 0
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let at; (at = next++) < files.length; ) rows[at] = await one(files[at]!, format as Format, output, folder)
  }))
  console.log(`${table(rows)}\n\nSizes are after gzip, as most servers send them.`)
  if (rows.some(({ failed }) => failed)) process.exitCode = 1
}

await main()
