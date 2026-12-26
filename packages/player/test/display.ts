/** Runs the worker's stage in Node, with the engine that ships or a fake one, on a pretended display. */
import { readFileSync } from 'node:fs'
import { Cmd, Op, type FromWorker, type ToWorker } from '../src/protocol.ts'
import type { PlayerOptions as All } from '../src/types.ts'
import type { Core, Exports } from '../src/worker/engine.ts'
import { moduleUrls } from '../src/worker/modules.ts'
import { test } from './helpers.ts'

export let parts: typeof import('./parts.ts')
test.beforeAll(async () => (parts = await import(`${new URL('.build/parts.js', import.meta.url)}`)) && undefined)

export type PlayerOptions = Partial<All>

/** One that can be added up without rounding, so that both runs come to the very same frames. */
export const REFRESH = 16.625
const root = new URL('../../../', import.meta.url)
const read = (path: string) => readFileSync(new URL(path, root))
export const files = ['bell', 'gears', 'location_pin', 'clock', 'rocket', 'star 2'].map((name) => `${read(`corpus/android/lottiefiles/${name}.json`)}`)
/** A square that goes from corner to corner in a color that can be set. */
export const colored = JSON.stringify({
  v: '5.7.0', w: 100, h: 100, ip: 0, op: 50, fr: 50, slots: { color: { p: { a: 0, k: [1, 0, 0] } } },
  layers: [{ ty: 4, ip: 0, op: 50, st: 0, ks: { p: { a: 1, k: [{ t: 0, s: [10, 10], i: { x: 1, y: 1 }, o: { x: 0, y: 0 } }, { t: 50, s: [90, 90] }] } }, shapes: [{ ty: 'rc', p: { k: [0, 0] }, s: { k: [20, 20] }, r: { k: 0 } }, { ty: 'fl', c: { sid: 'color' }, o: { k: 100 } }] }],
})
files.push(colored, colored)
const wasm = new Map<string, WebAssembly.Module>()
const module = (name: string) => wasm.get(name) ?? wasm.set(name, new WebAssembly.Module(read(`packages/player/dist/${name}.wasm`))).get(name)!

async function real(): Promise<Core> {
  const core = module('engine')
  const exports = new WebAssembly.Instance(core).exports as unknown as Exports
  const build = new TextDecoder().decode(WebAssembly.Module.customSections(core, 'build')[0])
  return { exports, extend: async (part) => void new WebAssembly.Instance(module(part as keyof typeof moduleUrls), { [build]: exports as any }) }
}

/** What a canvas keeps of `putImageData`. */
class FakeCanvas {
  pixels = new Uint32Array(1)
  cpu: boolean[] = []
  #width = 1
  #height = 1
  get width() { return this.#width }
  get height() { return this.#height }
  set width(width) { this.#size(width, this.#height) }
  set height(height) { this.#size(this.#width, height) }
  #size(width: number, height: number) {
    this.#width = width
    this.#height = height
    this.pixels = new Uint32Array(width * height)
  }
  getContext(_type: string, options: { willReadFrequently: boolean }) {
    this.cpu.push(options.willReadFrequently)
    return {
      putImageData: ({ data, width }: ImageData, _x: number, _y: number, x: number, y: number, w: number, h: number) => {
        const from = new Uint32Array(data.buffer, data.byteOffset, data.length >> 2)
        for (let row = y; row < y + h; row++) this.pixels.set(from.subarray(row * width + x, row * width + x + w), row * width + x)
      },
    }
  }
}

export type Step = (post: (...messages: ToWorker[]) => void, canvas: () => OffscreenCanvas) => void

export interface Seen {
  /** After each refresh, a number for what each canvas shows. */
  canvases: number[][]
  /** All canvases at the end. */
  last: Uint32Array[]
  events: FromWorker[][]
  /** How many pixels wide and high each canvas is. */
  sizes: string[][]
  /** Whether a canvas was empty after a refresh, though it had been drawn on before. */
  flashes: number
  /** Frames that were drawn ahead. */
  prepared: number
  /** For each time that a canvas was asked for a context, whether that was one for the processor. */
  cpu: boolean[][]
}

const hash = (pixels: Uint32Array) => pixels.reduce((sum, pixel) => Math.imul(sum ^ pixel, 0x01000193), pixels.length)

/** Runs what `steps` has for a refresh between that and the one before. `cost`: milliseconds of drawing one frame of one. */
export async function run(ahead: boolean, refreshes: number, steps: Map<number, Step[]>, { create = real, cost = (_id: number, _pixels: number): number => 0, worker = parts } = {}): Promise<Seen> {
  const { Animation, Clock, Stage } = worker
  const names = ['self', 'postMessage', 'requestAnimationFrame', 'performance', 'ImageData', 'createImageBitmap'] as const
  const before = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name))
  const { passed } = Clock.prototype
  const { prepare, draw } = Animation.prototype
  let now = 0
  let next: ((time: number) => void) | undefined
  let events: FromWorker[] = []
  const canvases: FakeCanvas[] = []
  const seen: Seen = { canvases: [], last: [], events: [], sizes: [], flashes: 0, prepared: 0, cpu: [] }
  const filled = new Set<number>()
  const self: { onmessage?: (event: { data: ToWorker[] }) => void } = {}
  const values = {
    self,
    postMessage: (all: FromWorker[]) => events.push(...all),
    requestAnimationFrame: (callback: (time: number) => void) => (next = callback),
    performance: { now: () => now, timeOrigin: 0 },
    // Images take their time.
    createImageBitmap: () => new Promise(() => {}),
    ImageData: class {
      constructor(public data: Uint8ClampedArray, public width: number, public height: number) {
        if (data.length !== width * height * 4) throw new Error('InvalidStateError')
      }
    },
  }
  try {
    for (const name of names) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: values[name] })
    // What it finds out by itself is never exact.
    Clock.prototype.passed = function () { this.refresh = REFRESH }
    Animation.ahead = ahead
    Animation.prototype.prepare = function (time) {
      seen.prepared++
      prepare.call(this, time)
    }
    Animation.prototype.draw = function (later) {
      const drawn = draw.call(this, later)
      now += cost(this.id, this.width * this.height)
      return drawn
    }
    new Stage(create)
    const canvas = () => {
      const it = new FakeCanvas()
      canvases.push(it)
      return it as unknown as OffscreenCanvas
    }
    for (let i = 1; i <= refreshes; i++) {
      for (const step of steps.get(i) ?? []) {
        step((...data) => self.onmessage!({ data }), canvas)
        // Files and modules are there at once, but not without promises.
        for (let n = 0; n < 5; n++) await new Promise(setImmediate)
      }
      const time = i * REFRESH
      // Work that takes longer than a refresh misses the next.
      if (now <= time) {
        now = time
        const callback = next
        next = undefined
        callback?.(time)
      }
      seen.canvases.push(canvases.map((it) => hash(it.pixels)))
      seen.sizes.push(canvases.map((it) => `${it.width}x${it.height}`))
      seen.flashes += canvases.filter((it, n) => it.pixels.length > 1 && filled.has(n) && !it.pixels.some(Boolean)).length
      canvases.forEach((it, n) => it.pixels.some(Boolean) && filled.add(n))
      seen.events.push(events)
      events = []
    }
    seen.last = canvases.map((it) => it.pixels)
    seen.cpu = canvases.map((it) => it.cpu)
    return seen
  } finally {
    names.forEach((name, i) => (before[i] ? Object.defineProperty(globalThis, name, before[i]!) : delete (globalThis as any)[name]))
    Clock.prototype.passed = passed
    Object.assign(Animation.prototype, { prepare, draw })
    Animation.ahead = true
  }
}

export const add = (id: number, source: string, options: PlayerOptions = {}, size = 80): Step => (post, canvas) =>
  post([Op.Add, id, id, canvas(), source, options as All], [Op.Size, id, size, size, 1], [Op.Listen, id, 3], [Op.Visible, id, true])
