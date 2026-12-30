/** The built site as a good host sends it: brotli or gzip, files with a hash in their name for a year, and the headers of README.md. */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliCompressSync, gzipSync } from 'node:zlib'

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.lottie': 'application/zip', '.wasm': 'application/wasm', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.mp3': 'audio/mpeg',
}
export const headers = {
  'content-security-policy': "default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://static.cloudflareinsights.com; worker-src 'self'; connect-src 'self' blob: https://cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; media-src 'self'; frame-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
  'strict-transport-security': 'max-age=63072000; includeSubDomains',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'cross-origin-opener-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
}
/** The other players need more: Rive reads images from blob:, lottie-web has eval for expressions, and Bloddie takes small animations from data:. */
export const loose = { ...headers, 'content-security-policy': headers['content-security-policy'].replace("'wasm-unsafe-eval'", "'wasm-unsafe-eval' 'unsafe-eval'").replace("connect-src 'self'", "connect-src 'self' data:").replace("img-src 'self'", "img-src 'self' blob:") }
/** A first visit in the benchmark has a path of its own, so that no cache knows it. */
const FRESH = /^\/bench\/fresh\/\w+\//
/** Files with a hash in their name never change. */
export const cached = { hashed: 'public, max-age=31536000, immutable', other: 'public, max-age=300' }

export async function serve(folder = fileURLToPath(new URL('../dist', import.meta.url)), port = 0) {
  const kept = new Map<string, Buffer>()
  const server = createServer((request, response) => {
    const asked = new URL(request.url!, 'http://x').pathname, path = asked.replace(FRESH, '/bench/')
    let file = join(folder, decodeURIComponent(path))
    if (file.endsWith('/')) file += 'index.html'
    if (!extname(file)) file += '.html'
    const missing = !file.startsWith(folder) || !existsSync(file) || !statSync(file).isFile()
    if (missing) file = join(folder, '404.html')
    if (!existsSync(file)) return void response.writeHead(404).end()
    const type = types[extname(file)] ?? 'application/octet-stream'
    const accepts = String(request.headers['accept-encoding'] ?? '')
    const encoding = /font|audio|zip/.test(type) ? '' : /\bbr\b/.test(accepts) ? 'br' : /gzip/.test(accepts) ? 'gzip' : ''
    const key = encoding + file
    let data = kept.get(key)
    if (!data) {
      data = readFileSync(file)
      if (encoding) data = encoding === 'br' ? brotliCompressSync(data) : gzipSync(data, { level: 9 })
      kept.set(key, data)
    }
    response.writeHead(missing ? 404 : 200, {
      ...(path.startsWith('/bench/') ? loose : headers), 'content-type': type, 'content-length': data.length, vary: 'accept-encoding', ...(encoding && { 'content-encoding': encoding }),
      // Each `/bench/fresh/<visit>/` path is unique per visit, so it is already cold across visits; `no-store` would also block same-page worker preloads (`bloddieEarly.worker`) and disagrees with `headers.ts`.
      'cache-control': file.includes('/_astro/') ? cached.hashed : cached.other,
    }).end(data)
  })
  await new Promise<void>((done) => server.listen(port, '127.0.0.1', done))
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, close: () => (server.closeAllConnections(), server.close()) }
}
if (import.meta.main) console.log((await serve(process.argv[2], Number(process.argv[3] ?? 4180))).url)
