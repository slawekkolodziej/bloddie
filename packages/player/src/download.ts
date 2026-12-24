export async function get(url: string): Promise<Response> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url} answered ${response.status}`)
  return response
}

/** Downloads a wasm file. It compiles while it arrives, off the thread that asked for it. */
export async function compile(url: string): Promise<WebAssembly.Module> {
  const response = await get(url)
  // Compiling while downloading needs the right content type, which not every static host sends.
  return response.headers.get('content-type')?.startsWith('application/wasm')
    ? WebAssembly.compileStreaming(response)
    : WebAssembly.compile(await response.arrayBuffer())
}
