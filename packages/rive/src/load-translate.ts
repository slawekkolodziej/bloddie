import { compile } from '../../player/src/download.ts'
import { compiled, once, take } from '../../player/src/worker/load.ts'
import { address } from './load-live.ts'
export * from './load-live.ts'

// Literal URLs let bundlers copy the same readers the build plugins use.
const files: Record<string, URL> = {
  'acts-shapes-mark': new URL('./plugins/riv/acts-shapes-mark.wasm', import.meta.url),
  'acts-lines-mark': new URL('./plugins/riv/acts-lines-mark.wasm', import.meta.url),
  'acts-drawings-mark': new URL('./plugins/riv/acts-drawings-mark.wasm', import.meta.url),
  'acts-pictures-mark': new URL('./plugins/riv/acts-pictures-mark.wasm', import.meta.url),
  'acts-all-mark': new URL('./plugins/riv/acts-all-mark.wasm', import.meta.url),
  'acts-full-mark': new URL('./plugins/riv/acts-full-mark.wasm', import.meta.url),
  'acts-shapes': new URL('./plugins/riv/acts-shapes.wasm', import.meta.url),
  'acts-shapes-core': new URL('./plugins/riv/acts-shapes-core.wasm', import.meta.url),
  'acts-lines': new URL('./plugins/riv/acts-lines.wasm', import.meta.url),
  'acts-lines-core': new URL('./plugins/riv/acts-lines-core.wasm', import.meta.url),
  'acts-drawings': new URL('./plugins/riv/acts-drawings.wasm', import.meta.url),
  'acts-drawings-core': new URL('./plugins/riv/acts-drawings-core.wasm', import.meta.url),
  'acts-pictures': new URL('./plugins/riv/acts-pictures.wasm', import.meta.url),
  'acts-pictures-core': new URL('./plugins/riv/acts-pictures-core.wasm', import.meta.url),
  'acts-all': new URL('./plugins/riv/acts-all.wasm', import.meta.url),
  'acts-full': new URL('./plugins/riv/acts-full.wasm', import.meta.url),
  'reel-shapes': new URL('./plugins/riv/reel-shapes.wasm', import.meta.url),
  'reel-shapes-core': new URL('./plugins/riv/reel-shapes-core.wasm', import.meta.url),
  'reel-lines': new URL('./plugins/riv/reel-lines.wasm', import.meta.url),
  'reel-lines-core': new URL('./plugins/riv/reel-lines-core.wasm', import.meta.url),
  'reel-drawings': new URL('./plugins/riv/reel-drawings.wasm', import.meta.url),
  'reel-drawings-core': new URL('./plugins/riv/reel-drawings-core.wasm', import.meta.url),
  'reel-pictures': new URL('./plugins/riv/reel-pictures.wasm', import.meta.url),
  'reel-pictures-core': new URL('./plugins/riv/reel-pictures-core.wasm', import.meta.url),
  'reel-all': new URL('./plugins/riv/reel-all.wasm', import.meta.url),
  'reel-full': new URL('./plugins/riv/reel-full.wasm', import.meta.url),
}
let told = false
export async function instantiate(url?: string) {
  if (!told) {
    told = true
    console.info('bloddie: For a much smaller download, compile .riv files with a build plugin or run optimize() once per file on your server.')
  }
  const base = address(url)
  const reader = (name: string) => {
    const path = url ? new URL(`plugins/riv/${name}.wasm`, base).href : files[name]!.href
    return once(compiled, path, () => compile(path))
  }
  const module = await once(compiled, base, async () => (await take('') as unknown as WebAssembly.Module | undefined) ?? compile(base))
  return { module, reader }
}
