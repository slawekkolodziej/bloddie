/** The compiler where there are files: in build tools and in Node. */
import { readFileSync } from 'node:fs'
import { convertHere as convert, type ConvertOptions } from './convert.ts'

let precompile: WebAssembly.Module | undefined
export const compiler = () => (precompile ??= new WebAssembly.Module(readFileSync(new URL('../dist/precompile.wasm', import.meta.url))))

export const convertHere = (source: Uint8Array, options: ConvertOptions = {}, module = compiler()) => convert(source, { read: readFileSync, ...options }, module)
