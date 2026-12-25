/** A static host as plain as they come, plus a log of what was asked for. */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.lottie': 'application/zip',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
}

const folders: Record<string, string> = {
  dist: join(root, 'dist'),
  site: join(root, '../vite/test/.site/dist'),
  fake: join(root, 'test/.build'),
  corpus: join(root, '../../corpus'),
  // The engine with something wrong with its modules: see below.
  slow: join(root, 'dist'),
  broken: join(root, 'dist'),
  mixed: join(root, 'dist'),
  late: join(root, 'dist'),
  shy: join(root, 'dist'),
}

const SLOW_MS = 1500

/** What was sent from `/once-NAME/…`, a folder that browsers may cache. `/sent-NAME` answers with it. */
const sent = new Map<string, string[]>()

/** The worker's half of `pixels` in helpers.ts. Never opens a context itself, since the first one decides its settings. */
const probe = `
;{
  const canvases = new Map(), contexts = new Map()
  const { getContext } = OffscreenCanvas.prototype
  OffscreenCanvas.prototype.getContext = function (...options) {
    const context = getContext.apply(this, options)
    contexts.set(this, context)
    return context
  }
  addEventListener('message', ({ data }) => {
    for (const [op, , key, canvas] of data) if (op === 2 && canvas) canvases.set(key, canvas)
  })
  const channel = new BroadcastChannel('pixels')
  channel.onmessage = ({ data: key }) => {
    const canvas = canvases.get(key)
    if (!canvas) return
    const { width, height } = canvas
    channel.postMessage([key, contexts.get(canvas)?.getImageData(0, 0, width, height) ?? new ImageData(width, height)])
  }
}`

/**
 * Makes decoding go wrong for a worker opened as `worker.js?faults=fail,hang`. The first time that an image is decoded
 * one of these happens to it, which one depends on the image and on `seed`: `fail`, `hang` for good, `slow`, or `ok`.
 * With `times` it takes that many tries until it works. A message on the channel `faults` is what happens to all from then on.
 */
const faults = `
;{
  const { searchParams } = new URL(import.meta.url)
  const plan = searchParams.get('faults')?.split(',')
  const seed = Number(searchParams.get('seed')), times = Number(searchParams.get('times') ?? 1)
  const tries = new Map(), { createImageBitmap } = self
  let all
  new BroadcastChannel('faults').onmessage = ({ data }) => (all = data)
  if (plan) self.createImageBitmap = async (from, ...how) => {
    if (!(from instanceof Blob)) return createImageBitmap(from, ...how)
    let key = seed
    for (const byte of new Uint8Array(await from.arrayBuffer())) key = (Math.imul(key, 31) + byte) >>> 0
    const count = tries.get(key) ?? 0
    tries.set(key, count + 1)
    const fault = all ?? (count < times ? plan[(key >>> 5) % plan.length] : 'ok')
    if (fault === 'fail') throw new DOMException('Injected', 'InvalidStateError')
    if (fault === 'hang') return new Promise(() => {})
    if (fault === 'slow') await new Promise((done) => setTimeout(done, 100 + ((key >>> 9) % 900)))
    return createImageBitmap(from, ...how)
  }
}`

/** What a page has asked for since it was opened with `?count` at its end, for each browser. */
const counts = new Map<string, string[]>()

export function serve(port: number) {
  return createServer((request, response) => {
    const url = new URL(request.url!, 'http://localhost')
    const agent = request.headers['user-agent']!
    if (url.pathname === '/count') return response.end(JSON.stringify(counts.get(agent)))
    if (url.searchParams.has('count')) counts.set(agent, [])
    if (request.headers.referer?.endsWith('?count') || /worker-/.test(`${request.headers.referer}`)) counts.get(agent)?.push(url.pathname)
    const strict = url.searchParams.has('strict')
    // What a careful site sends. blob: and unsafe-eval are deliberately missing.
    if (strict || request.headers.referer?.includes('strict')) {
      response.setHeader(
        'content-security-policy',
        "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; connect-src 'self'; style-src 'self'; img-src 'self'",
      )
    }
    response.setHeader('access-control-allow-origin', '*')
    if (url.pathname === '/page') {
      response.setHeader('content-type', types['.html']!)
      return response.end(url.searchParams.get('html') ?? '<!doctype html><meta charset="utf-8"><title>test</title><body></body>')
    }
    const [, folder = '', ...rest] = decodeURIComponent(url.pathname).split('/')
    const once = /^once-(.*)/.exec(folder)?.[1]
    if (once) {
      sent.set(once, [...(sent.get(once) ?? []), rest.join('/')])
      response.setHeader('cache-control', 'max-age=3600')
    }
    if (folder.startsWith('sent-')) return response.end(JSON.stringify(sent.get(folder.slice(5))))
    const base = once ? folders.dist : folders[folder]
    const file = base && normalize(join(base, ...rest))
    if (!file || !file.startsWith(base) || !existsSync(file) || !statSync(file).isFile()) {
      response.statusCode = 404
      return response.end('not found')
    }
    const type = url.searchParams.get('type') ?? types[extname(file)] ?? 'application/octet-stream'
    response.setHeader('content-type', type)
    // As a host should do it for names with a hash in them.
    if (folder === 'site' && rest.includes('assets')) response.setHeader('cache-control', 'max-age=31536000')
    const isModule = !file.endsWith('engine.wasm')
    if (folder === 'broken' && isModule) {
      response.statusCode = 503
      return response.end()
    }
    // Only the worker gets the engine, not the page.
    if (folder === 'shy' && request.headers.referer?.endsWith('/page')) {
      response.statusCode = 503
      return response.end()
    }
    if ((folder === 'slow' && isModule) || (folder === 'late' && !isModule)) return void setTimeout(() => createReadStream(file).pipe(response), SLOW_MS)
    if (folder === 'mixed' && !isModule) {
      // The last byte belongs to the name of the build: a core that some cache kept from another one.
      const data = readFileSync(file)
      data[data.length - 1]! ^= 1
      return response.end(data)
    }
    if (file.endsWith('worker.js')) return response.end(readFileSync(file) + (agent.includes('Firefox') ? probe : '') + (url.searchParams.has('faults') ? faults : ''))
    createReadStream(file).pipe(response)
  }).listen(port)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) serve(Number(process.env.PORT ?? 4317))
