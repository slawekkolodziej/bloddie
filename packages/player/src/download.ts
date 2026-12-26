/**
 * Two more tries for what breaks off, as downloads do on bad connections and when a phone sleeps. What a server says is
 * final: only that is a plain Error.
 */
export function insist<T>(make: () => Promise<T>): Promise<T> {
  const again = (error: Error) => {
    if (error.constructor === Error) throw error
    return new Promise((done) => setTimeout(done, 500)).then(make)
  }
  return make().catch(again).catch(again)
}

/** By default whatever else the page waits for matters more: before its photos an engine costs more than it gains. */
export async function get(url: string, early?: Promise<Response>, priority: RequestPriority = 'low'): Promise<Response> {
  const response = await (early ?? fetch(url, { priority }))
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response
}

/** What the worker gets of an animation. */
export const content = (response: Response): Promise<ArrayBuffer | MessagePort> => response.arrayBuffer()

/** Downloads a wasm file. It compiles while it arrives, off the thread that asked for it. */
export async function compile(url: string, early?: Promise<Response>, priority?: RequestPriority): Promise<WebAssembly.Module> {
  const response = await get(url, early, priority)
  // Compiling while downloading needs the right content type, which not every static host sends.
  return response.headers.get('content-type')?.startsWith('application/wasm')
    ? WebAssembly.compileStreaming(response)
    : WebAssembly.compile(await response.arrayBuffer())
}
