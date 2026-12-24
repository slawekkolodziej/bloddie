/** Whatever else the page waits for matters more: before its photos an engine costs more than it gains. */
export async function get(url: string, early?: Promise<Response>): Promise<Response> {
  const response = await (early ?? fetch(url, { priority: 'low' }))
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response
}

/** Downloads a wasm file. It compiles while it arrives, off the thread that asked for it. */
export async function compile(url: string, early?: Promise<Response>): Promise<WebAssembly.Module> {
  const response = await get(url, early)
  // Compiling while downloading needs the right content type, which not every static host sends.
  return response.headers.get('content-type')?.startsWith('application/wasm')
    ? WebAssembly.compileStreaming(response)
    : WebAssembly.compile(await response.arrayBuffer())
}
