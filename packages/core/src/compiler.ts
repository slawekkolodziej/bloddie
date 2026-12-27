/** The compiler where there are files: in build tools and in Node. */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { convertHere as convert, type ConvertOptions } from './convert.ts'

/** Where the files of this package are. As a path, because `new URL` with a name is something for browsers to Next.js. */
export const here = dirname(fileURLToPath(import.meta.url))

declare global {
  /** Only webpack has it. That gives threads a URL for browsers, so there they start from their path. All others need the URL written out where the thread starts. */
  const __webpack_require__: unknown
}

let precompile: WebAssembly.Module | undefined
export const compiler = () => (precompile ??= new WebAssembly.Module(readFileSync(join(here, '../dist/precompile.wasm'))))
export const rivBytes = () => readFileSync(join(here, '../dist/rive-compile.wasm'))
let riv: WebAssembly.Module | undefined
export const rivCompiler = () => (riv ??= new WebAssembly.Module(rivBytes()))

export const convertHere = (source: Uint8Array, options: ConvertOptions = {}, module = compiler()) => convert(source, { read: readFileSync, ...options }, module)
