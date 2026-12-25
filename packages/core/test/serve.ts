import { createReadStream, existsSync, statSync } from 'node:fs'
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
    response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream', ...(fixed && { 'cache-control': 'max-age=31536000' }) })
    if (slowly?.(file, response)) return
    createReadStream(file).pipe(response)
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, close: () => (server.closeAllConnections(), server.close()) }
}
