/**
 * Serves the page, the players and the corpus. Animations are the work of strangers: whatever comes out of here may run
 * nothing but our own scripts, and those of lottie-web's expressions in a frame that belongs to nobody.
 */
import { execFileSync } from 'node:child_process'
import { createReadStream, readdirSync, readFileSync, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join, sep } from 'node:path'
import { createGzip, gzipSync } from 'node:zlib'
import { MIME } from './archive.ts'
import { builtFile, made } from './compile.ts'
import { flat } from './corpus.ts'
import { NPM, WAYS, type FileInfo, type Listing, type Row, type Setup, type Way } from './files.ts'
import { marksOf, setMark } from './marks.ts'
import { APP, CORPUS, fileOf, INDEX, MADE, MODULES, PLAYER, ROOT } from './paths.ts'
import { layersOf } from './rive.ts'

const PORT = Number(process.env.PORT ?? 8080)

const TYPES: Record<string, string> = {
  ...MIME, '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm', '.bin': 'application/octet-stream', '.riv': 'application/octet-stream',
  '.lottie': 'application/zip', '.zip': 'application/zip', '.tgs': 'application/gzip', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2',
}
const PACKED = new Set(['.html', '.js', '.css', '.json', '.wasm', '.svg', '.ttf', '.otf'])

/** For all: isolated pages have clocks that are good enough to tell what a frame takes. */
const COMMON = {
  'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp', 'cross-origin-resource-policy': 'same-origin',
  'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-robots-tag': 'noindex',
}
const NOTHING = "default-src 'none'; base-uri 'none'; form-action 'none'"
const POLICY = {
  page: `${NOTHING}; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self' data: blob:; img-src 'self' data: blob:; font-src 'self' data: blob:; media-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-src 'self'; frame-ancestors 'none'`,
  // Expressions are code, and lottie-web runs it. It gets the animation in a message, and can talk to nobody else.
  // To Safari its own address is not `'self'` there.
  frame: (host: string) => `${NOTHING}; sandbox allow-scripts; script-src http://${host} https://${host} 'unsafe-eval'; img-src data: blob:; font-src data:; style-src 'unsafe-inline'; frame-ancestors 'self'`,
  built: `${NOTHING}; img-src 'self' data:; style-src 'unsafe-inline'; frame-ancestors 'self'`,
  file: `${NOTHING}; sandbox`,
}

const version = (name: string): string => JSON.parse(readFileSync(join(MODULES, name, 'package.json'), 'utf8')).version
const versions = Object.fromEntries(NPM.map((name) => [name, version(name)])) as Setup['versions']
/** The build that is there now. Its name is in the addresses of its files, so a reload after a build gets the new ones. */
function current(): Setup['bloddie'] {
  const built = Math.max(...readdirSync(PLAYER, { recursive: true, withFileTypes: true }).filter((it) => it.isFile()).map((it) => statSync(join(it.parentPath, it.name)).mtimeMs))
  let commit = ''
  try {
    commit = execFileSync('git', ['-C', ROOT, 'rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    // It works without Git, too.
  }
  return { id: Math.round(built / 1000).toString(36), commit, built: new Date(built).toISOString() }
}

class Refusal extends Error {
  status: number
  constructor(status: number, text: string) {
    super(text)
    this.status = status
  }
}
const heldOut = () => new Refusal(403, 'This is a hold-out file: they are our exam, and nobody looks at them while working on the player')
const lost = () => new Refusal(404, 'There is no such file')

/** The index as it is on the disk, also after `pnpm run index`. */
const index = (() => {
  const file = join(INDEX, 'files.json')
  let at = 0
  let known: { files: Map<string, FileInfo>; held: Set<string>; open: Buffer; exam: Buffer }
  return () => {
    const { mtimeMs } = statSync(file)
    if (mtimeMs !== at) {
      const all: FileInfo[] = JSON.parse(readFileSync(file, 'utf8'))
      const pack = (some: FileInfo[]) => gzipSync(JSON.stringify(listing(some)))
      const held = new Set(all.flatMap(({ holdout, path, beside }) => (holdout ? [path, ...beside] : [])))
      known = { files: new Map(all.map((it) => [it.path, it])), held, open: pack(all.filter(({ holdout }) => !holdout)), exam: pack(all.filter(({ holdout }) => holdout)) }
      at = mtimeMs
    }
    return known
  }
})()

function listing(all: FileInfo[]): Listing {
  const list = () => {
    const places = new Map<string, number>()
    return { at: (name: string) => places.get(name) ?? (places.set(name, places.size), places.size - 1), all: () => [...places.keys()] }
  }
  const [sites, categories, exporters, tags] = [list(), list(), list(), list()]
  const rows = all.map((it): Row => [
    it.path, sites.at(it.site), categories.at(it.category), exporters.at(it.exporter), it.bytes, it.gzip, it.width, it.height, it.rate, it.first, it.last, it.layers, it.tags.map(tags.at),
  ])
  return { sites: sites.all(), categories: categories.all(), exporters: exporters.all(), tags: tags.all(), rows }
}

/** Agents never look at hold-out files, so nothing gives one away unless it is asked for as such. */
function animation(path: string, exam: boolean): FileInfo {
  const it = index().files.get(path)
  if (!it) throw lost()
  if (it.holdout && !exam) throw heldOut()
  return it
}

function inside(folder: string, path: string): string {
  const file = join(folder, path)
  if (!file.startsWith(folder + sep) || path.split('/').some((part) => part.startsWith('.') && part !== '.') || path.includes('\0')) throw lost()
  return file
}

type Headers = Record<string, string>
const FOREVER = { 'cache-control': 'private, max-age=31536000, immutable' }
const FOR_A_DAY = { 'cache-control': 'private, max-age=86400' }
const FRESH = { 'cache-control': 'no-cache' }

async function send(request: IncomingMessage, response: ServerResponse, file: string, headers: Headers) {
  const stat = statSync(file, { throwIfNoEntry: false })
  const type = TYPES[extname(file).toLowerCase()]
  if (!stat?.isFile() || !type) throw lost()
  const etag = `"${stat.size.toString(36)}-${Math.round(stat.mtimeMs).toString(36)}"`
  const all: Headers = { 'content-security-policy': POLICY.file, 'content-type': type, etag, ...headers }
  if (request.headers['if-none-match'] === etag) return void response.writeHead(304, all).end()
  const pack = PACKED.has(extname(file).toLowerCase()) && stat.size > 1000 && /\bgzip\b/.test(request.headers['accept-encoding'] ?? '')
  response.writeHead(200, { ...all, vary: 'accept-encoding', ...(pack ? { 'content-encoding': 'gzip' } : { 'content-length': `${stat.size}` }) })
  if (request.method === 'HEAD') return void response.end()
  const stream = createReadStream(file)
  stream.on('error', () => response.destroy())
  response.on('close', () => stream.destroy())
  // Most requests are for the grid, where time matters more than a tenth of the bytes.
  if (pack) stream.pipe(createGzip({ level: 4 })).pipe(response)
  else stream.pipe(response)
}

const json = (response: ServerResponse, it: unknown, headers: Headers = FRESH) => void response.writeHead(200, { 'content-type': 'application/json', ...headers }).end(JSON.stringify(it))

/** Listings are packed already. */
function list(request: IncomingMessage, response: ServerResponse, packed: Buffer) {
  const etag = `"${statSync(join(INDEX, 'files.json')).mtimeMs.toString(36)}"`
  if (request.headers['if-none-match'] === etag) return void response.writeHead(304).end()
  response.writeHead(200, { 'content-type': 'application/json', 'content-encoding': 'gzip', etag, ...FRESH }).end(packed)
}

async function bodyOf(request: IncomingMessage): Promise<any> {
  let text = ''
  for await (const part of request) if ((text += part).length > 20_000) throw new Refusal(413, 'Too long')
  try {
    return JSON.parse(text)
  } catch {
    throw new Refusal(400, 'Not JSON')
  }
}

async function answer(request: IncomingMessage, response: ServerResponse) {
  const url = new URL(request.url!, 'http://localhost')
  const path = (() => {
    try {
      return decodeURIComponent(url.pathname)
    } catch {
      throw lost()
    }
  })()
  if (request.method === 'PUT' && path === '/api/marks') {
    // Only our own page may write.
    if (request.headers['sec-fetch-site'] !== 'same-origin') throw new Refusal(403, 'Only for the page itself')
    const it = await bodyOf(request)
    const { holdout } = animation(`${it?.path}`, it?.exam === true)
    return json(response, setMark(it.path, holdout, it) ?? null)
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') throw new Refusal(405, 'Only GET')

  const [, first, ...rest] = path.split('/')
  const exam = first === 'exam'
  const kind = exam ? rest.shift() : first
  const tail = rest.join('/')
  switch (kind) {
    case 'api':
      if (tail === 'setup') return json(response, { bloddie: current(), versions } satisfies Setup)
      if (tail === 'list') return list(request, response, exam ? index().exam : index().open)
      if (tail === 'marks') return json(response, marksOf(exam))
      if (tail.startsWith('file/')) return json(response, animation(tail.slice(5), exam))
      if (tail.startsWith('layers/')) return json(response, layersOf(readFileSync(fileOf(animation(tail.slice(7), exam).path))) ?? null)
      break
    case 'files':
      if (!exam && index().held.has(tail)) throw heldOut()
      return send(request, response, tail.startsWith('made/') ? inside(MADE, tail.slice(5)) : inside(CORPUS, tail), FOR_A_DAY)
    case 'flat': {
      const { path } = animation(tail, exam)
      const text = (() => {
        try {
          return flat(path)
        } catch (error) {
          throw new Refusal(422, (error as Error).message)
        }
      })()
      const pack = /\bgzip\b/.test(request.headers['accept-encoding'] ?? '')
      response.writeHead(200, { 'content-type': 'application/json', ...FOR_A_DAY, ...(pack && { 'content-encoding': 'gzip' }) })
      return void response.end(pack ? gzipSync(text, { level: 4 }) : text)
    }
    case 'build': {
      const [way, ...parts] = rest
      if (!WAYS.includes(way as Way)) throw lost()
      const { path } = animation(parts.join('/'), exam)
      const gone = new AbortController()
      response.on('close', () => gone.abort())
      const it = await made(path, way as Way, current().id, gone.signal).catch((error) => {
        throw new Refusal(422, error.message)
      })
      return json(response, it)
    }
    case 'built':
      return send(request, response, inside(builtFile(''), tail), { ...FOREVER, ...(tail.endsWith('.html') && { 'content-security-policy': POLICY.built }) })
    case 'bloddie':
      // The policy of a worker is the one it comes with.
      return send(request, response, inside(PLAYER, tail.replace(/^[^/]*\//, '')), { ...FOREVER, 'content-security-policy': POLICY.page })
    case 'npm': {
      const it = NPM.find((name) => tail.startsWith(`${name}@${versions[name]}/`))
      if (!it) throw lost()
      // The frame that needs one of them has no origin.
      return send(request, response, inside(join(MODULES, it), tail.slice(`${it}@${versions[it]}/`.length)), { ...FOREVER, 'cross-origin-resource-policy': 'cross-origin' })
    }
    case 'frame':
      return void response.writeHead(200, { 'content-type': 'text/html', 'content-security-policy': POLICY.frame(/^[\w.:-]+$/.exec(request.headers.host ?? '')?.[0] ?? 'localhost'), 'cross-origin-resource-policy': 'cross-origin', ...FRESH })
        .end(`<!doctype html><meta charset="utf-8"><title>lottie-web</title><style>html,body,#stage{height:100%;margin:0;overflow:hidden}</style><div id="stage"></div><script src="/npm/lottie-web@${versions['lottie-web']}/build/player/lottie.min.js"></script><script src="/frame.js"></script>`)
  }
  if (path === '/frame.js') return send(request, response, inside(APP, 'frame.js'), { ...FRESH, 'cross-origin-resource-policy': 'cross-origin' })
  if (path === '/') return send(request, response, join(APP, 'index.html'), { ...FRESH, 'content-security-policy': POLICY.page })
  return send(request, response, inside(APP, path.slice(1)), first === 'assets' ? FOREVER : FRESH)
}

createServer((request, response) => {
  for (const [name, value] of Object.entries(COMMON)) response.setHeader(name, value)
  answer(request, response).catch((error) => {
    const status = error instanceof Refusal ? error.status : 500
    if (status === 500) console.error(request.url, error)
    if (response.headersSent) return response.destroy()
    response.writeHead(status, { 'content-type': 'application/json', 'content-security-policy': POLICY.file, 'cache-control': 'no-store' }).end(JSON.stringify({ error: status === 500 ? 'The server has failed' : error.message }))
  })
}).listen(PORT, process.env.HOST ?? 'localhost', () => console.log(`http://localhost:${PORT}`))

index()
