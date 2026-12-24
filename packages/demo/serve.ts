/** Serves the demo. It is plain files; this only maps the built player and the corpus next to them. */
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('.', import.meta.url))
const mounts = { '/bloddie/': join(here, '../player/dist'), '/corpus/': join(here, '../../corpus'), '/': join(here, 'site') }
const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
}

const port = Number(process.env.PORT ?? 4318)
createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url!, 'http://localhost').pathname)
  const [prefix, folder] = Object.entries(mounts).find(([prefix]) => path.startsWith(prefix))!
  const file = normalize(join(folder, path === '/' ? 'index.html' : path.slice(prefix.length)))
  if (!file.startsWith(folder) || !existsSync(file) || !statSync(file).isFile()) {
    response.statusCode = 404
    return response.end('not found')
  }
  response.setHeader('content-type', types[extname(file)] ?? 'application/octet-stream')
  response.setHeader('cache-control', 'no-cache')
  createReadStream(file).pipe(response)
}).listen(port, () => console.log(`http://localhost:${port}`))
