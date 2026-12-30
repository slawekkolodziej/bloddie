/** A static host as plain as they come, plus a log of what was asked for. */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'
import { crc32, deflateSync } from 'node:zlib'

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
  site: join(root, '../vite/test/.site/standalone/dist'),
  fake: join(root, 'test/.build'),
  corpus: join(root, '../../corpus'),
  // The engine with something wrong with its modules: see below.
  slow: join(root, 'dist'),
  broken: join(root, 'dist'),
  mixed: join(root, 'dist'),
  late: join(root, 'dist'),
  shy: join(root, 'dist'),
  little: join(root, 'dist'),
}

const SLOW_MS = 1500

/** What was sent from `/once-NAME/…`, a folder that browsers may cache. `/sent-NAME` answers with it. */
const sent = new Map<string, string[]>()

/**
 * What goes wrong in a folder named `/once-NAME~FILE~cut~2/…`: the first two answers for that file break off in the middle,
 * or with `refused` say 503. Animations are there under `corpus/`.
 */
function spoil(folder: string, file: string, data: Buffer, response: ServerResponse) {
  const [, bad, how, times] = folder.split('~')
  if (!file.endsWith(bad!) || sent.get(folder)!.filter((it) => it === file).length > Number(times)) return false
  if (how === 'refused') response.writeHead(503, { 'cache-control': 'no-store' }).end()
  else response.writeHead(200, { 'content-length': data.length }).write(data.subarray(0, data.length >> 1), () => setTimeout(() => response.destroy(), 20))
  return true
}

/** The worker's half of `pixels` and `middles` in helpers.ts. Never opens a context itself, since the first one decides its settings. */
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
  const watched = new Map()
  const { putImageData } = OffscreenCanvasRenderingContext2D.prototype
  OffscreenCanvasRenderingContext2D.prototype.putImageData = function (...what) {
    putImageData.apply(this, what)
    const { width, height } = this.canvas
    watched.get(this.canvas)?.add(this.getImageData(width >> 1, height >> 1, 1, 1).data.join())
  }
  const middles = new BroadcastChannel('middles')
  middles.onmessage = ({ data: [key, ask] }) => {
    const canvas = canvases.get(key)
    if (ask) middles.postMessage([...watched.get(canvas)])
    else watched.set(canvas, new Set())
  }
  const channel = new BroadcastChannel('pixels')
  channel.onmessage = ({ data: key }) => {
    const canvas = canvases.get(key)
    if (!canvas) return
    const { width, height } = canvas
    channel.postMessage([key, contexts.get(canvas)?.getImageData(0, 0, width, height) ?? new ImageData(width, height)])
  }
}`

/**
 * Makes things go wrong for a worker opened as `worker.js?faults=fail,hang`. The first time that an image is decoded one
 * of these happens to it, which one depends on the image and on `seed`: `fail`, `hang` for good, `slow`, or `ok`. With
 * `times` it takes that many tries until it works. A message on the channel `faults` is what happens to all from then on.
 *
 * But `sleep` is what a phone does to a worker when its screen goes off for a while: time is up for every timer at once,
 * downloads break off, and what is being decoded fails or never comes.
 */
export const faults = `
;{
  const { searchParams } = new URL(import.meta.url)
  const plan = searchParams.get('faults').split(',')
  const seed = Number(searchParams.get('seed')), times = Number(searchParams.get('times') ?? 1)
  const { createImageBitmap, fetch, setTimeout, clearTimeout } = self
  const tries = new Map(), timers = new Map(), asleep = new Set()
  let all, naps = 0
  new BroadcastChannel('faults').onmessage = ({ data }) => {
    if (data !== 'sleep') return (all = data)
    naps++
    const late = [...timers]
    timers.clear()
    for (const [id, run] of late) {
      clearTimeout(id)
      run()
    }
    asleep.forEach((wake) => wake())
  }
  self.setTimeout = (run, ms, ...how) => {
    const id = setTimeout(() => {
      timers.delete(id)
      run(...how)
    }, ms)
    timers.set(id, () => run(...how))
    return id
  }
  self.clearTimeout = (id) => {
    timers.delete(id)
    clearTimeout(id)
  }
  AbortSignal.timeout = (ms) => {
    const stop = new AbortController()
    self.setTimeout(() => stop.abort(new DOMException('Too late', 'TimeoutError')), ms)
    return stop.signal
  }
  self.fetch = async (url, how) => {
    const stop = new AbortController()
    const wake = () => stop.abort(new TypeError('Asleep'))
    asleep.add(wake)
    how?.signal?.addEventListener('abort', () => stop.abort(how.signal.reason))
    try {
      const it = await fetch(url, { ...how, signal: stop.signal })
      return new Response(await it.arrayBuffer(), it)
    } finally {
      asleep.delete(wake)
    }
  }
  self.createImageBitmap = async (from, ...how) => {
    const nap = naps
    const decode = async () => {
      const it = await createImageBitmap(from, ...how)
      if (nap === naps) return it
      if (naps & 1) return new Promise(() => {})
      throw new DOMException('Asleep', 'InvalidStateError')
    }
    if (!(from instanceof Blob)) return decode()
    let key = seed
    for (const byte of new Uint8Array(await from.arrayBuffer())) key = (Math.imul(key, 31) + byte) >>> 0
    const count = tries.get(key) ?? 0
    tries.set(key, count + 1)
    const fault = all ?? (count < times ? plan[(key >>> 5) % plan.length] : 'ok')
    if (fault === 'fail') throw new DOMException('Injected', 'InvalidStateError')
    if (fault === 'hang') return new Promise(() => {})
    if (fault === 'slow') await new Promise((done) => setTimeout(done, 100 + ((key >>> 9) % 900)))
    return decode()
  }
}`

/** A PNG of one pixel. */
function pixel(...color: number[]) {
  const part = (name: string, body: Buffer) => {
    const data = Buffer.concat([Buffer.from(name), body])
    const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)]
    length.writeUInt32BE(body.length)
    sum.writeUInt32BE(crc32(data))
    return Buffer.concat([length, data, sum])
  }
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
  const header = Buffer.from([0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0])
  return Buffer.concat([signature, part('IHDR', header), part('IDAT', deflateSync(Buffer.from([0, ...color]))), part('IEND', Buffer.alloc(0))])
}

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
    // `/pixel/200,30,90.png`, half a second later.
    const color = /^\/pixel\/([\d,]+)/.exec(url.pathname)?.[1]
    if (color) {
      response.setHeader('content-type', 'image/png')
      return void setTimeout(() => response.end(pixel(...color.split(',').map(Number))), 500)
    }
    // `/said/{…}.json`, as slow as a module from `slow`.
    const said = /^\/said\/(.*)\.json$/.exec(url.pathname)?.[1]
    if (said) return void setTimeout(() => response.end(decodeURIComponent(said)), SLOW_MS)
    const [, folder = '', ...rest] = decodeURIComponent(url.pathname).split('/')
    const once = /^once-(.*)/.exec(folder)?.[1]
    if (once) {
      sent.set(once, [...(sent.get(once) ?? []), rest.join('/')])
      response.setHeader('cache-control', 'max-age=3600')
    }
    if (folder.startsWith('sent-')) return response.end(JSON.stringify(sent.get(folder.slice(5))))
    const base = !once ? folders[folder] : rest[0] === 'corpus' ? join(root, '../..') : folders.dist
    const file = base && normalize(join(base, ...rest))
    if (!file || !file.startsWith(base) || !existsSync(file) || !statSync(file).isFile()) {
      response.statusCode = 404
      return response.end('not found')
    }
    const type = url.searchParams.get('type') ?? types[extname(file)] ?? 'application/octet-stream'
    response.setHeader('content-type', type)
    if (once?.includes('~') && spoil(once, rest.join('/'), readFileSync(file), response)) return
    // As a host should do it for names with a hash in them.
    if (folder === 'site' && rest.includes('assets')) response.setHeader('cache-control', 'max-age=31536000')
    const isModule = !/(engine|original)\.wasm$/.test(file)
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
    if (folder === 'mixed' && file.endsWith('shapes.wasm')) {
      // Change the namespace of an optional module that some cache kept from another build.
      const data = readFileSync(file)
      const name = WebAssembly.Module.imports(new WebAssembly.Module(data))[0]!.module
      data[data.indexOf(name)]! ^= 1
      return response.end(data)
    }
    if (folder === 'little' && file.endsWith('engine.wasm')) {
      // At most 256 MB of memory instead of 768: these are the maximum in its declaration, 4096 and 12288 pages.
      const data = readFileSync(file)
      data[data.indexOf(Buffer.from([1, 17, 0x80, 0x60])) + 3] = 0x20
      return response.end(data)
    }
    if (file.endsWith('worker.js')) return response.end(readFileSync(file) + (agent.includes('Firefox') ? probe : '') + (url.searchParams.has('faults') ? faults : ''))
    createReadStream(file).pipe(response)
  }).listen(port, function (this: Server) {
    console.log(`port ${(this.address() as AddressInfo).port}`)
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) serve(Number(process.env.PORT ?? 0))
