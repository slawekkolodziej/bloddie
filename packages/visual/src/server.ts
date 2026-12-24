import { createReadStream, statSync } from "node:fs"
import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { extname, join, normalize, sep } from "node:path"

const TYPES: Record<string, string> = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json",
  ".wasm": "application/wasm", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp",
}

export interface StaticServer {
  origin: string
  /** Bytes sent per URL path, for page-load measurements. */
  sent: Map<string, number>
  close(): void
}

/** Serves folders and in-memory pages on a loopback port of its own. */
export async function serveStatic(mounts: Record<string, string>, pages: Record<string, string> = {}): Promise<StaticServer> {
  const sent = new Map<string, number>()
  const server: Server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url!, "http://x").pathname)
    if (path in pages) {
      response.writeHead(200, { "content-type": "text/html" }).end(pages[path])
      return
    }
    const mount = Object.keys(mounts).find((m) => path.startsWith(m))
    const file = mount && normalize(join(mounts[mount], path.slice(mount.length)))
    const inside = file?.startsWith(join(mounts[mount!], sep))
    const stat = inside ? statSync(file!, { throwIfNoEntry: false }) : undefined
    if (!file || !stat?.isFile()) {
      response.writeHead(404).end()
      return
    }
    sent.set(path, (sent.get(path) ?? 0) + stat.size)
    response.writeHead(200, {
      "content-type": TYPES[extname(file)] ?? "application/octet-stream",
      "content-length": stat.size,
    })
    createReadStream(file).pipe(response)
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, sent, close: () => server.close() }
}
