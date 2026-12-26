import { readFileSync, statSync } from "node:fs"
import { createServer, type Server } from "node:http"
import type { AddressInfo } from "node:net"
import { stripTypeScriptTypes } from "node:module"
import { extname, join, normalize, sep } from "node:path"
import { gzipSync } from "node:zlib"

const TYPES: Record<string, string> = {
  ".html": "text/html", ".ts": "text/javascript", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json",
  ".wasm": "application/wasm", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp",
}

export interface StaticServer {
  origin: string
  /** Bytes sent per URL path since it was last cleared. */
  sent: Map<string, number>
  close(): void
}

/** Cross-origin isolation, which gives pages a timer that counts in 5 microseconds instead of 100. */
const ISOLATED = { "cross-origin-opener-policy": "same-origin", "cross-origin-embedder-policy": "require-corp" }

/**
 * Expressions in corpus files are scripts from strangers. They may talk to this server, which has nothing
 * but the corpus and the players, and to nobody else on this machine or beyond.
 */
const CONFINED = { "content-security-policy": "default-src 'self' data: blob: 'unsafe-inline' 'unsafe-eval'" }

/** Animations ask for names that are not valid URLs. */
function decoded(path: string): string {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}

/**
 * Serves folders, or single files, and in-memory pages on a loopback port of its own. TypeScript goes out as JavaScript.
 * With `gzip` files are compressed like a CDN would, so `sent` holds transfer sizes.
 */
export async function serveStatic(
  mounts: Record<string, string>,
  pages: Record<string, string> = {},
  { gzip = false } = {},
): Promise<StaticServer> {
  const sent = new Map<string, number>()
  const compressed = new Map<string, Buffer>()
  const server: Server = createServer((request, response) => {
    const path = decoded(new URL(request.url!, "http://x").pathname)
    if (path in pages) {
      response.writeHead(200, { "content-type": path.endsWith(".json") ? "application/json" : "text/html", ...ISOLATED, ...CONFINED }).end(pages[path])
      return
    }
    const mount = Object.keys(mounts).find((m) => path.startsWith(m))
    const file = mount && normalize(join(mounts[mount], path.slice(mount.length)))
    const inside = path === mount || file?.startsWith(join(mounts[mount!], sep))
    const stat = inside ? lookAt(file!) : undefined
    if (!file || !stat?.isFile()) {
      response.writeHead(404).end()
      return
    }
    let body: Buffer = readFileSync(file)
    if (file.endsWith(".ts")) body = Buffer.from(stripTypeScriptTypes(body.toString()))
    const headers: Record<string, string> = { ...ISOLATED, "content-type": TYPES[extname(file)] ?? "application/octet-stream" }
    if (gzip && !file.includes("bench-fl.")) {
      if (!compressed.has(file)) compressed.set(file, gzipSync(body, { level: 9 }))
      body = compressed.get(file)!
      headers["content-encoding"] = "gzip"
    }
    sent.set(path, (sent.get(path) ?? 0) + body.length)
    response.writeHead(200, { ...headers, "content-length": String(body.length) }).end(body)
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, sent, close: () => server.close() }
}

/** Nothing for names that no file can have, such as a whole `data:` URL behind a folder. */
function lookAt(file: string) {
  try {
    return statSync(file, { throwIfNoEntry: false })
  } catch {
    return undefined
  }
}
