/** Lottie to a compiled animation, with the compiler in compiler.wasm. Knows nothing about bundlers. */
import { readFileSync } from 'node:fs'
import { deflateRawSync } from 'node:zlib'
import { BINARY } from '../../player/src/worker/modules.ts'

/** The same as in the player's worker/load.ts. */
const IMAGES = 1 << 16

interface Exports {
  memory: WebAssembly.Memory
  blood_alloc(len: number, align: number): number
  bc_open(ptr: number, len: number): bigint
  bc_problem(h: bigint): number
  bc_info(h: bigint, out: number, n: number): number
  bc_sources(h: bigint): number
  bc_warnings(h: bigint): number
  bc_asset(h: bigint, kind: number, index: number, ptr: number, len: number): number
  bc_write(h: bigint): number
  bc_out(h: bigint, ptr: number, len: number): number
}

/** An image or font that the file refers to but does not contain. */
export interface Source {
  kind: 'image' | 'font'
  index: number
  path: string
}

export interface CompileOptions {
  /** Finds what the file only refers to. What it does not answer stays a reference. */
  load?: (source: Source) => Promise<Uint8Array | undefined> | Uint8Array | undefined
  /** Deflate the result, for hosts that only compress files they know. The player inflates it. On by default. */
  pack?: boolean
}

export interface Compiled {
  data: Uint8Array
  /** Bits of the engine's modules that it takes to draw it, without the one that reads it. */
  modules: number
  /** For the end of its URL, after `#`: what the worker can fetch before it has the file. */
  needs: number
  width: number
  height: number
  frameRate: number
  firstFrame: number
  lastFrame: number
  /** What was skipped or repaired in the source. */
  warnings: string[]
}

/** The file cannot be compiled, but may well play as it is. */
export class UnfitError extends Error {}

const problems: Record<string, string> = { '-2': 'it is not a Lottie file', '-4': 'it is too large or too deeply nested' }

/** The byte before a packed file. The player's worker/load.ts undoes it. */
const PACKED = 0xb2

let compiler: WebAssembly.Module | undefined

export async function compile(source: Uint8Array, { load, pack = true }: CompileOptions = {}): Promise<Compiled> {
  compiler ??= new WebAssembly.Module(readFileSync(new URL('../dist/compiler.wasm', import.meta.url)))
  // An instance for each file: a trap leaves nothing behind, and memory is freed as a whole.
  const x = new WebAssembly.Instance(compiler).exports as unknown as Exports
  const put = (data: Uint8Array): [ptr: number, len: number] => {
    const ptr = x.blood_alloc(data.length || 1, 16) >>> 0
    if (!ptr) throw new UnfitError('out of memory')
    new Uint8Array(x.memory.buffer).set(data, ptr)
    return [ptr, data.length]
  }
  const output = (length: number) => {
    const [ptr] = put(new Uint8Array(length))
    x.bc_out(h, ptr, length)
    return new Uint8Array(x.memory.buffer).slice(ptr, ptr + length)
  }
  const lines = (length: number) => new TextDecoder().decode(output(length)).split('\n').slice(0, -1)

  const h = x.bc_open(...put(source))
  const problem = x.bc_problem(h)
  if (problem) throw new UnfitError(problems[problem] ?? 'the compiler failed')
  for (const line of load ? lines(x.bc_sources(h)) : []) {
    const [, kind, index, path] = /^(\d) (\d+) (.*)/.exec(line) ?? []
    if (!path || /^data:/.test(path)) continue
    const data = await load!({ kind: kind === '0' ? 'image' : 'font', index: Number(index), path })
    if (data) x.bc_asset(h, Number(kind), Number(index), ...put(data))
  }
  const [info] = put(new Uint8Array(28))
  x.bc_info(h, info, 7)
  const [width, height, frameRate, firstFrame, lastFrame, modules, images] = new Float32Array(x.memory.buffer, info, 7)
  const warnings = lines(x.bc_warnings(h))
  const length = x.bc_write(h)
  if (length < 0) throw new UnfitError(new TextDecoder().decode(output(x.bc_out(h, 0, 0))))
  let data = output(length)
  if (pack) {
    const packed = deflateRawSync(data, { level: 9, memLevel: 9 })
    data = Buffer.concat([Buffer.of(PACKED), packed])
  }
  const needs = modules! | BINARY | (images ? IMAGES : 0)
  return { data, modules: modules!, needs, width: width!, height: height!, frameRate: frameRate!, firstFrame: firstFrame!, lastFrame: lastFrame!, warnings }
}
