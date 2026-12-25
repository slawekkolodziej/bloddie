/** What a Lottie file can become without an engine: a picture, or elements that CSS moves. Knows nothing about bundlers. */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Elements } from './elements.ts'

/** Those of blood/precompile. */
interface Exports {
  memory: WebAssembly.Memory
  blood_alloc(len: number, align: number): number
  bc_open(ptr: number, len: number): bigint
  bc_problem(h: bigint): number
  bc_info(h: bigint, out: number, n: number): number
  bc_sources(h: bigint): number
  bc_image(h: bigint, index: number, ptr: number, len: number): number
  bc_picture(h: bigint, frame: number, most: number): number
  bc_sheets(h: bigint, name: number, nameLen: number, first: number, last: number, most: number): number
  bc_out(h: bigint, ptr: number, len: number): number
}

export interface ConvertOptions {
  /** Finds the images that the file only refers to. */
  load?: (path: string) => Promise<Uint8Array | undefined> | Uint8Array | undefined
  /**
   * The frame to make a picture of, for before the engine is there. `'first'` is the one it starts with, or for
   * a loop that starts empty one from its middle.
   */
  still?: Moment
  /** Also as elements that only CSS moves: these frames, or all if it is empty. */
  elements?: readonly number[]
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

export interface Converted {
  still: Still | undefined
  /** Why there is no still, if one was asked for. */
  stillProblem: string | undefined
  elements: Sheets | undefined
  /** Why there are none, if they were asked for. */
  elementsProblem: string | undefined
  /** Bits of the engine's modules that it takes to draw it. */
  modules: number
  width: number
  height: number
  frameRate: number
  firstFrame: number
  lastFrame: number
}

const problems: Record<string, string> = { '-2': 'it is not a Lottie file', '-4': 'it is too large or too deeply nested' }

/** Pictures inside of a still travel twice, so those above this many bytes are not worth it. */
const MAX_IMAGES = 30_000

let precompile: WebAssembly.Module | undefined

/** Fails if it is no Lottie file, or one that the player would not take either. */
export async function convert(source: Uint8Array, { load, still: moment, elements: segment }: ConvertOptions = {}): Promise<Converted> {
  precompile ??= new WebAssembly.Module(readFileSync(new URL('../dist/precompile.wasm', import.meta.url)))
  // An instance for each file: a trap leaves nothing behind, and memory is freed as a whole.
  const x = new WebAssembly.Instance(precompile).exports as unknown as Exports
  const put = (data: Uint8Array): [ptr: number, len: number] => {
    const ptr = x.blood_alloc(data.length || 1, 16) >>> 0
    if (!ptr) throw new Error('out of memory')
    new Uint8Array(x.memory.buffer).set(data, ptr)
    return [ptr, data.length]
  }
  /** The answer of the last call. */
  const output = () => {
    const [ptr, length] = put(new Uint8Array(x.bc_out(h, 0, 0)))
    x.bc_out(h, ptr, length)
    return new TextDecoder().decode(new Uint8Array(x.memory.buffer, ptr, length))
  }

  const h = x.bc_open(...put(source))
  const problem = x.bc_problem(h)
  if (problem) throw new Error(problems[problem] ?? 'it cannot be read')
  if (load) {
    x.bc_sources(h)
    for (const line of output().split('\n')) {
      const [, index, path] = /^(\d+) (.+)/.exec(line) ?? []
      const data = path && !/^data:/.test(path) && (await load(path))
      if (data) x.bc_image(h, Number(index), ...put(data))
    }
  }
  const [info] = put(new Uint8Array(36))
  x.bc_info(h, info, 9)
  const [width, height, frameRate, firstFrame, lastFrame, modules, loops, speed, bounce] = new Float32Array(x.memory.buffer, info, 9)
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
      const svg = output()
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
    const text = output()
    if (length < 0) elementsProblem = text
    else {
      const [head, html, css] = text.split('\n') as [string, string, string]
      const [count, area, ...rests] = head.split(' ').map(Number)
      elements = { html, css, width: width!, height: height!, seconds: (to - from) / frameRate!, rests: rests as [number, number], settings: { loops: loops!, speed: speed!, bounce: !!bounce }, count: count!, area: area! }
    }
  }
  return { still, stillProblem, elements, elementsProblem, modules: modules!, width: width!, height: height!, frameRate: frameRate!, firstFrame: firstFrame!, lastFrame: lastFrame! }
}
