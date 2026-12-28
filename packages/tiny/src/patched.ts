/**
 * Makes a player of the base and a patch: see docs/decisions/0012-patches.md. Only pages that have a patch load this, and with the first patch the
 * worker of patch-worker.ts. That does the work, so the page's thread stays free, and the workers of the players are what they are without patches.
 */

const wasm = (bytes: ArrayBuffer) => new Response(bytes, { headers: { 'content-type': 'application/wasm' } })

/** The bytes at a URL. */
export const bytesAt = async (url: string | URL, priority?: RequestPriority) => {
  const response = await fetch(url, { priority })
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response.arrayBuffer()
}

let told = false

/**
 * The player that a patch makes of the base, as the answer of a server, which the page takes in the place of a download. Without a patch it is the
 * base. `script` is where patch-worker.ts is. If something is wrong with any of them, it is the finished build at `whole`, and the console says so once.
 */
export function patched(base: Promise<ArrayBuffer>, patch: Promise<ArrayBuffer> | undefined, script: string, whole: string, priority?: RequestPriority): Promise<Response> {
  let worker: Worker | undefined
  const made = !patch ? base : new Promise<ArrayBuffer>((done, fail) => {
    // Load the worker alongside its inputs. Only the base is needed again.
    Promise.all([base, patch]).then(([old, bytes]) => worker?.postMessage([old, bytes], [bytes])).catch(fail)
    // A worker has to be same-origin, but what it imports only needs CORS.
    const far = new URL(script, document.baseURI).origin !== location.origin
    worker = new Worker(far ? URL.createObjectURL(new Blob([`import ${JSON.stringify(script)}`], { type: 'text/javascript' })) : script, { type: 'module' })
    worker.onmessage = ({ data }) => (typeof data === 'string' ? fail(data) : done(data))
    worker.onerror = fail
  })
  return made.finally(() => worker?.terminate()).then(wasm, (error) => {
    if (!told) console.warn(`bloddie: A smaller player could not be put together, so the page loads ${whole} instead. Check that all files of "levels/" are there and of one version.`, error)
    told = true
    return fetch(whole, { priority })
  })
}
