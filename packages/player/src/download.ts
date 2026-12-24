export async function get(url: string): Promise<Response> {
  let response: Response | undefined
  if (COMPILED) {
    const key = url.replace(/#.*/, '')
    const early = globalThis.bloddieEarly?.[key]
    // Its content can be read once.
    if (early) delete bloddieEarly![key]
    response = await early?.catch(() => undefined)
  }
  // Whatever else the page is waiting for matters more.
  response ??= await (COMPILED ? fetch(url, { priority: 'low' }) : fetch(url))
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
