/**
 * Drawing ahead must not show. The worker's stage with the engine that ships runs on a pretended display and gets the
 * same orders twice, once drawing ahead and once not. After every refresh the canvases and the events have to agree.
 */
import { readFileSync } from 'node:fs'
import { Cmd, Op, type FromWorker, type ToWorker } from '../src/protocol.ts'
import type { PlayerOptions as All } from '../src/types.ts'
import type { Core, Exports } from '../src/worker/engine.ts'
import { moduleUrls } from '../src/worker/modules.ts'
import { expect, file, test } from './helpers.ts'


let parts: typeof import('./parts.ts')
test.beforeAll(async () => (parts = await import(`${new URL('.build/parts.js', import.meta.url)}`)) && undefined)

type PlayerOptions = Partial<All>

/** One that can be added up without rounding, so that both runs come to the very same frames. */
const REFRESH = 16.625
const root = new URL('../../../', import.meta.url)
const read = (path: string) => readFileSync(new URL(path, root))
const files = ['bell', 'gears', 'location_pin', 'clock', 'rocket', 'star 2'].map((name) => `${read(`corpus/android/lottiefiles/${name}.json`)}`)
/** A square that goes from corner to corner in a color that can be set. */
const colored = JSON.stringify({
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
  getContext() {
    return {
      putImageData: ({ data, width }: ImageData, _x: number, _y: number, x: number, y: number, w: number, h: number) => {
        const from = new Uint32Array(data.buffer, data.byteOffset, data.length >> 2)
        for (let row = y; row < y + h; row++) this.pixels.set(from.subarray(row * width + x, row * width + x + w), row * width + x)
      },
    }
  }
}

type Step = (post: (...messages: ToWorker[]) => void, canvas: () => OffscreenCanvas) => void

interface Seen {
  /** After each refresh, a number for what each canvas shows. */
  canvases: number[][]
  /** All canvases at the end. */
  last: Uint32Array[]
  events: FromWorker[][]
  /** Frames that were drawn ahead. */
  prepared: number
}

const hash = (pixels: Uint32Array) => pixels.reduce((sum, pixel) => Math.imul(sum ^ pixel, 0x01000193), pixels.length)

/** Runs what `steps` has for a refresh between that and the one before. `cost`: milliseconds of drawing one frame of one. */
async function run(ahead: boolean, refreshes: number, steps: Map<number, Step[]>, { create = real, cost = (_id: number): number => 0 } = {}): Promise<Seen> {
  const { Animation, Clock, Stage } = parts
  const names = ['self', 'postMessage', 'requestAnimationFrame', 'performance', 'ImageData', 'createImageBitmap'] as const
  const before = names.map((name) => Object.getOwnPropertyDescriptor(globalThis, name))
  const { passed } = Clock.prototype
  const { prepare, draw } = Animation.prototype
  let now = 0
  let next: ((time: number) => void) | undefined
  let events: FromWorker[] = []
  const canvases: FakeCanvas[] = []
  const seen: Seen = { canvases: [], last: [], events: [], prepared: 0 }
  const self: { onmessage?: (event: { data: ToWorker[] }) => void } = {}
  const values = {
    self,
    postMessage: (all: FromWorker[]) => events.push(...all),
    requestAnimationFrame: (callback: (time: number) => void) => (next = callback),
    performance: { now: () => now, timeOrigin: 0 },
    // Images take their time.
    createImageBitmap: () => new Promise(() => {}),
    ImageData: class { constructor(public data: Uint8ClampedArray, public width: number, public height: number) {} },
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
      now += cost(this.id)
      return draw.call(this, later)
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
      seen.events.push(events)
      events = []
    }
    seen.last = canvases.map((it) => it.pixels)
    return seen
  } finally {
    names.forEach((name, i) => (before[i] ? Object.defineProperty(globalThis, name, before[i]!) : delete (globalThis as any)[name]))
    Clock.prototype.passed = passed
    Object.assign(Animation.prototype, { prepare, draw })
    Animation.ahead = true
  }
}

const add = (id: number, source: string, options: PlayerOptions = {}, size = 80): Step => (post, canvas) =>
  post([Op.Add, id, id, canvas(), source, options as All], [Op.Size, id, size, size, 1], [Op.Listen, id, 3], [Op.Visible, id, true])

/** The same with and without. Answers how it was with it. */
async function same(refreshes: number, steps: Map<number, Step[]>, how?: Parameters<typeof run>[3]) {
  const without = await run(false, refreshes, steps, how)
  const seen = await run(true, refreshes, steps, how)
  expect(without.prepared).toBe(0)
  for (let i = 0; i < refreshes; i++) {
    expect(seen.events[i], `events at refresh ${i + 1}`).toEqual(without.events[i])
    expect(seen.canvases[i], `canvases at refresh ${i + 1}`).toEqual(without.canvases[i])
  }
  return seen
}

/** Whatever a page does with its animations. */
function orders(seed: number, refreshes: number) {
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const below = (n: number) => Math.floor(random() * n)
  const steps = new Map<number, Step[]>()
  const at = (i: number, step: Step) => steps.set(i, [...(steps.get(i) ?? []), step])
  const options = (): PlayerOptions => {
    const all: PlayerOptions[] = [
      { speed: 0.25 + random() * 3 }, { direction: random() < 0.5 ? -1 : 1 }, { bounce: random() < 0.5 }, { loop: random() < 0.5 || 1 + below(3) },
      { frameRate: (['display', 'file', 20] as const)[below(3)]! }, { segment: random() < 0.3 ? null as any : [below(10), 12 + below(12)] }, { fit: random() < 0.5 ? 'cover' : 'contain' },
    ]
    return all[below(all.length)]!
  }
  let ids = 0
  const alive: number[] = []
  const start = (i: number) => {
    alive.push(++ids)
    at(i, add(ids, files[below(files.length)]!, { autoplay: true, loop: random() < 0.7, ...options() }, 40 + below(60)))
  }
  for (let n = 0; n < 3; n++) start(1 + below(4))
  let hidden = false
  let reduced = false
  const away = new Set<number>()
  for (let i = 6; i < refreshes; i++) {
    // Stretches with an order at every refresh, as with scrolling, and others with none.
    if (random() > (i % 100 < 25 ? 0.9 : 0.12)) continue
    const id = alive[below(alive.length)]!
    const command = (cmd: Cmd, a?: number) => at(i, (post) => post([Op.Command, id, cmd, a]))
    const what = below(23)
    if (what < 4) command(Cmd.Seek, random() * 40)
    else if (what < 6) command(Cmd.SeekPart, random())
    else if (what < 8) command(Cmd.Pause)
    else if (what < 12) command(Cmd.Play)
    else if (what < 13) command(Cmd.Stop)
    else if (what < 15) { const it = options(); at(i, (post) => post([Op.Set, id, it])) }
    else if (what < 16) { const w = 30 + below(70), h = 30 + below(70); at(i, (post) => post([Op.Size, id, w, h, 1])) }
    else if (what < 17) {
      const back = away.delete(id)
      if (!back) away.add(id)
      at(i, (post) => post([Op.Visible, id, back]))
    } else if (what < 18) {
      hidden = !hidden
      const now = [hidden, reduced] as const
      at(i, (post) => post([Op.Page, ...now]))
    } else if (what > 21) {
      reduced = !reduced
      const now = [hidden, reduced] as const
      at(i, (post) => post([Op.Page, ...now]))
    } else if (what > 19) {
      // Not everybody has it, which is an error at the same time.
      const color = JSON.stringify({ k: [random(), random(), random()] })
      at(i, (post) => post([Op.Slot, id, 'color', color]))
    } else if (what < 19 && alive.length > 1) {
      alive.splice(alive.indexOf(id), 1)
      at(i, (post) => post([Op.Remove, id], [Op.Forget, id]))
    } else if (alive.length < 5) start(i)
  }
  return steps
}

const SEEDS = Number(process.env.SEEDS ?? 12)

test('whatever a page does, every refresh shows and tells the same as without drawing ahead', async () => {
  test.setTimeout(SEEDS * 5000)
  let drawn = 0
  let different = 0
  for (let seed = 1; seed <= SEEDS; seed++) {
    await test.step(`seed ${seed}`, async () => {
      const { prepared, canvases } = await same(600, orders(seed * 7919, 600))
      drawn += prepared
      different += new Set(canvases.map(String)).size
    })
  }
  expect(drawn / SEEDS).toBeGreaterThan(150)
  expect(different / SEEDS).toBeGreaterThan(150)
})

/** How many frames were shown, and for how many of them it is another time since the last than it is in the file. */
function moments({ events }: Seen, id: number, from: number, fps: number) {
  const off = events.flatMap((of, i) => (i < from ? [] : of.filter((e) => e[0] === id && e[1] === 'frame').map((e) => (e[2] as number) - (i * REFRESH * fps) / 1000)))
  return { count: off.length, uneven: off.filter((it, i) => i && Math.abs(it - off[i - 1]!) > 0.05).length }
}

const long = (frames: number) => JSON.stringify({ ...JSON.parse(colored), op: frames })

test('those that take turns move evenly', async () => {
  for (const [cost, share] of [[6, 1], [8, 0.5], [10, 0.5], [12, 0.5], [14, 0.5]] as const) {
    const steps = new Map([[1, [add(1, long(5000), { autoplay: true }), add(2, long(5001), { autoplay: true })]]])
    const seen = await run(true, 900, steps, { cost: () => cost })
    for (const id of [1, 2]) {
      const { count, uneven } = moments(seen, id, 300, 50)
      expect(count / 600, `${cost} ms`).toBeGreaterThan(share * 0.7)
      // Every few seconds it tries to draw more often, which is too much here.
      expect(uneven, `${cost} ms`).toBeLessThan(count * 0.05)
    }
  }
})

test('nobody waits long for a turn, even if every frame takes longer than a refresh', async () => {
  for (const costs of [[20, 20], [20, 20, 20], [18, 18]]) {
    const steps = new Map([[1, costs.map((_, i) => add(i + 1, long(5000 + i), { autoplay: true }))]])
    const { events } = await run(true, 1800, steps, { cost: (id) => costs[id - 1]! })
    for (const id of costs.keys()) {
      const at = events.flatMap((of, i) => (of.some((e) => e[0] === id + 1 && e[1] === 'frame') ? [i] : []))
      expect(Math.max(...at.slice(1).map((it, i) => it - at[i]!)), `${costs}`).toBeLessThan(12)
    }
  }
})

test('a frame drawn ahead waits for its image, too', async () => {
  const core = async (): Promise<Core> => ({ exports: parts.fakeEngine(), extend: async () => {} })
  const late = JSON.stringify(file({ op: 200, assets: [{ id: 'a', p: 'data:image/png;base64,AAAA', w: 10, h: 10, from: 30 }] }))
  const steps = new Map([[1, [add(1, late, { autoplay: true })]]])
  const { events, last } = await same(120, steps, { create: core })
  // Red is the frame: the last before the image.
  expect(last[0]![0]! & 255).toBe(29)
  expect(events.flat().filter((e) => e[1] === 'error')).toEqual([])
})
