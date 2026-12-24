/** Lottie to a compiled animation, with the compiler in compiler.wasm. Knows nothing about bundlers. */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { deflateRawSync } from 'node:zlib'
import { BINARY } from '../../player/src/worker/modules.ts'
import type { Elements } from './elements.ts'

interface Exports {
  memory: WebAssembly.Memory
  blood_alloc(len: number, align: number): number
  bc_open(ptr: number, len: number): bigint
  bc_problem(h: bigint): number
  bc_info(h: bigint, out: number, n: number): number
  bc_sources(h: bigint): number
  bc_warnings(h: bigint): number
  bc_asset(h: bigint, kind: number, index: number, ptr: number, len: number): number
  bc_picture(h: bigint, frame: number, most: number): number
  bc_sheets(h: bigint, name: number, nameLen: number, first: number, last: number, most: number): number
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
  /**
   * The frame to make a picture of, for before the engine is there. `'first'` is the one it starts with, or for
   * a loop that starts empty one from its middle.
   */
  still?: Moment
  /** Also as elements that only CSS moves: these frames, or all if it is empty. */
  elements?: readonly number[]
  /** Deflate the result, for hosts that only compress files they know. The player inflates it. On by default. */
  pack?: boolean
}

/** `loop`: it repeats and does not have to start where it starts. */
export interface Moment {
  frame: number | 'first'
  loop?: boolean
  /** The first and last frame it plays, if not all, and whether it starts at the last. */
  segment?: readonly [number, number]
  backwards?: boolean
}

/** A frame as a picture that needs no engine. */
export interface Still {
  /** Empty when there is nothing to see in it. */
  svg: string
  frame: number
}

export interface Sheets extends Elements {
  /** How many elements there are. */
  count: number
  /** What they cover together, in times of the picture. Browsers keep the pixels of each. */
  area: number
}

export interface Compiled {
  still: Still | undefined
  /** Why there is no still, if one was asked for. */
  stillProblem: string | undefined
  elements: Sheets | undefined
  /** Why there are none, if they were asked for. */
  elementsProblem: string | undefined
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

/** Pictures inside of a still travel twice, so those above this many bytes are not worth it. */
const MAX_IMAGES = 30_000

/** The byte before a packed file. The player's worker/load.ts undoes it. */
const PACKED = 0xb2

let compiler: WebAssembly.Module | undefined

export async function compile(source: Uint8Array, { load, still: moment, elements: segment, pack = true }: CompileOptions = {}): Promise<Compiled> {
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
  const [info] = put(new Uint8Array(36))
  x.bc_info(h, info, 9)
  const [width, height, frameRate, firstFrame, lastFrame, modules, loops, speed, bounce] = new Float32Array(x.memory.buffer, info, 9)
  const warnings = lines(x.bc_warnings(h))
  const length = x.bc_write(h)
  if (length < 0) throw new UnfitError(new TextDecoder().decode(output(x.bc_out(h, 0, 0))))
  let data = output(length)
  if (pack) {
    const packed = deflateRawSync(data, { level: 9, memLevel: 9 })
    data = Buffer.concat([Buffer.of(PACKED), packed])
  }
  let still: Still | undefined
  let stillProblem: string | undefined
  if (moment) {
    const [first, last] = moment.segment ?? [firstFrame!, lastFrame!]
    const begin = typeof moment.frame === 'number' ? moment.frame : moment.backwards ? last! : first!
    const frames = [begin]
    // Only what repeats can start anywhere without skipping something.
    if (moment.frame === 'first' && moment.loop) for (const part of [0.5, 0.25, 0.75]) frames.push(first! + (last! - first!) * part)
    for (const frame of frames) {
      const length = x.bc_picture(h, frame, MAX_IMAGES)
      const svg = new TextDecoder().decode(output(x.bc_out(h, 0, 0)))
      if (length < 0) stillProblem = svg
      else if (svg || !still) still = { svg, frame }
      if (length) break
    }
  }
  let elements: Sheets | undefined
  let elementsProblem: string | undefined
  if (segment) {
    const [from, to] = segment.length ? [Math.max(segment[0]!, firstFrame!), Math.min(segment[1]!, lastFrame!)] : [firstFrame!, lastFrame!]
    // Two animations on one page must not share names, and one that is there twice should.
    const name = `b${createHash('sha256').update(source).update(`${from} ${to}`).digest('hex').slice(0, 6)}_`
    const length = x.bc_sheets(h, ...put(new TextEncoder().encode(name)), from, to, 0xffffffff)
    const text = new TextDecoder().decode(output(x.bc_out(h, 0, 0)))
    if (length < 0) elementsProblem = text
    else {
      const [head, html, css] = text.split('\n') as [string, string, string]
      const [count, area, ...rests] = head.split(' ').map(Number)
      elements = { html, css, width: width!, height: height!, seconds: (to - from) / frameRate!, rests: rests as [number, number], settings: { loops: loops!, speed: speed!, bounce: !!bounce }, count: count!, area: area! }
    }
  }
  const needs = modules! | BINARY
  return { data, elements, elementsProblem, still, stillProblem, modules: modules!, needs, width: width!, height: height!, frameRate: frameRate!, firstFrame: firstFrame!, lastFrame: lastFrame!, warnings }
}
