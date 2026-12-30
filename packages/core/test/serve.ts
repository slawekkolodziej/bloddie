import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { createServer, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join } from 'node:path'

const types: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.css': 'text/css', '.svg': 'image/svg+xml' }

/** At the root of a host of its own: some write absolute URLs. `slowly`: takes care of some files itself. */
export async function serve(folder: string, slowly?: (file: string, response: ServerResponse) => boolean) {
  const server = createServer((request, response) => {
    let file = join(folder, decodeURIComponent(new URL(request.url!, 'http://x').pathname))
    if (!extname(file)) file += file.endsWith('/') ? 'index.html' : '.html'
    if (!existsSync(file) || !statSync(file).isFile()) return void response.writeHead(404).end()
    // As a host should do it for names with a hash in them.
    const fixed = !/\.html$/.test(file)
    response.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream')
    if (fixed) response.setHeader('cache-control', 'max-age=31536000')
    if (slowly?.(file, response)) return
    createReadStream(file).pipe(response)
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, close: () => (server.closeAllConnections(), server.close()) }
}

/** At the end of the script of a worker: says what color the middle of its canvas has. */
const EYES = `
;{
  const { getContext } = OffscreenCanvas.prototype
  const contexts = new Map()
  let canvas
  OffscreenCanvas.prototype.getContext = function (...how) {
    const context = getContext.apply(this, how)
    contexts.set(this, context)
    return context
  }
  addEventListener('message', ({ data }) => {
    for (const [op, , , given] of data) if (op === 2 && given) canvas = given
  })
  const channel = new BroadcastChannel('seen')
  setInterval(() => {
    const context = contexts.get(canvas)
    if (context) channel.postMessage([...context.getImageData(canvas.width >> 1, canvas.height >> 1, 1, 1).data])
  }, 8)
}`

/** A host that sends animations only as far as the test says. Beyond that it goes on byte by byte, as WebKit keeps the last part to itself until the next is there. `more`: goes to the end of the worker's script. */
export async function drip(folder: string, more = '') {
  let part = 0
  const { url, close } = await serve(folder, (file, response) => {
    if (!/\.(js|bin)$/.test(file)) return false
    const data = readFileSync(file)
    // Install before the worker receives its canvas. The image decoder may arrive later.
    if (file.endsWith('.js')) return data.includes('putImageData') && (response.end(data + EYES + more), true)
    let at = 0
    response.flushHeaders()
    const timer = setInterval(() => {
      if (at < data.length && part >= 0) response.write(data.subarray(at, (at += at < data.length * part ? 5000 : 1)))
      if (at < data.length && part >= 0) return
      clearInterval(timer)
      if (part < 0) response.destroy()
      else response.end()
    }, 2)
    return true
  })
  return {
    url,
    close,
    /** Less than nothing breaks it off. */
    send: (upTo: number) => void (part = upTo),
  }
}
