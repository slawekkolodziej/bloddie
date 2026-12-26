/** Fewer pixels while the device cannot keep up, and all of them as soon as it can or nothing moves. */
import { Cmd, Op } from '../src/protocol.ts'
import { add, colored, run, type PlayerOptions, type Step } from './display.ts'
import { expect, test } from './helpers.ts'

const SIDE = 200
const FULL = `${SIDE}x${SIDE}`
/** A square that goes back and forth for `op` frames, 50 a second, or for only the first `until`. */
function moving(op = 5000, until = op) {
  const file = JSON.parse(colored)
  const [layer] = file.layers
  const ways = { i: { x: 1, y: 1 }, o: { x: 0, y: 0 } }
  layer.ks.p.k = Array.from({ length: until / 50 + 1 }, (_, i) => ({ t: i * 50, s: i & 1 ? [90, 90] : [10, 10], ...ways }))
  layer.op = op
  return JSON.stringify({ ...file, op })
}
/** Milliseconds a frame takes that takes `ms` with all pixels. */
const dear = (ms: number) => (_: number, pixels: number) => (ms * pixels) / SIDE ** 2
const seconds = (n: number) => Math.round(n * 60)

const one = (options: PlayerOptions = {}, source = moving()) => new Map<number, Step[]>([[1, [add(1, source, { autoplay: true, ...options }, SIDE)]]])
const at = (steps: Map<number, Step[]>, second: number, step: Step) => steps.set(seconds(second), [step])
const frames = ({ events }: Awaited<ReturnType<typeof run>>, id: number, from: number, to: number) =>
  events.slice(seconds(from), seconds(to)).flat().filter((e) => e[0] === id && e[1] === 'frame').length / (to - from)

/** The size it has most of the time from `second` on: now and then it tries a larger one. */
function usual(sizes: string[][], second: number) {
  const counts = new Map<string, number>()
  for (const [size] of sizes.slice(seconds(second))) counts.set(size!, (counts.get(size!) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])[0]![0]
}

test('draws less sharp instead of less often', async () => {
  const { sizes, flashes, canvases } = await run(true, seconds(20), one(), { cost: dear(25) })
  expect(sizes[seconds(1)]).toEqual([FULL])
  expect(usual(sizes, 5)).toBe('140x140')
  expect(flashes).toBe(0)
  // At nearly every refresh there is another picture.
  const late = canvases.slice(seconds(4)).map(String)
  expect(late.filter((it, i) => it !== late[i - 1]).length / late.length).toBeGreaterThan(0.93)
})

test('a file that suddenly becomes dear is slowed down soon, but not for a moment', async () => {
  // As media6degrees, whose frames take 7 times as long from the third second on.
  for (const ms of [26, 60]) {
    const easy = seconds(2)
    let drawn = 0
    const { sizes } = await run(true, seconds(4), one(), { cost: (_, pixels) => (++drawn < easy ? 4 : dear(ms)(0, pixels)) })
    const from = sizes.findIndex(([size], i) => i > easy && size !== FULL)
    expect(from - easy, `${ms} ms`).toBeGreaterThan(32)
    expect(from - easy, `${ms} ms`).toBeLessThan(120)
  }
})

test('a larger canvas gets down to as few pixels as one of 2 megapixels, and is sharp when it stands still', async () => {
  const large = 2200
  const steps = at(new Map([[1, [add(1, moving(), { autoplay: true }, large)]]]), 1.5, (post) => post([Op.Command, 1, Cmd.Pause]))
  const { sizes } = await run(true, seconds(1.6), steps, { cost: (_, pixels) => pixels / 7.5e4 })
  const [side] = sizes[seconds(1.5) - 2]![0]!.split('x').map(Number) as [number]
  expect(side ** 2).toBeLessThan(2_073_600 * 0.52)
  expect(side ** 2).toBeGreaterThan(2_073_600 * 0.33)
  expect(sizes.at(-1)).toEqual([`${large}x${large}`])
})

test('a larger canvas begins with 2 megapixels, and has all of them as soon as the device proves fast enough', async () => {
  const large = 2200
  const add2 = (options: PlayerOptions) => new Map<number, Step[]>([[1, [add(1, moving(), options, large)]]])
  const { sizes, flashes } = await run(true, seconds(1.5), add2({ autoplay: true }), { cost: (_, pixels) => pixels / 1e6 })
  const side = (i: number) => +sizes[i]![0]!.split('x')[0]!
  const first = sizes.findIndex(([size]) => size && size !== `${large}x${large}`)
  expect(side(first) ** 2).toBeLessThan(2_100_000)
  expect(side(first) ** 2).toBeGreaterThan(1_400_000)
  expect(sizes.slice(seconds(1)).flat().every((size) => size === `${large}x${large}`)).toBe(true)
  expect(flashes).toBe(0)
  // Whoever does not move is sharp from the beginning.
  const still = await run(true, seconds(0.5), add2({}), { cost: (_, pixels) => pixels / 1e6 })
  expect(new Set(still.sizes.slice(3).flat())).toEqual(new Set([`${large}x${large}`]))
})

test('a larger canvas that comes later begins the same way, and gets smaller where that is too much', async () => {
  const large = 2200
  // The worker has been there for a second, as with the second animation of a page or a slow download.
  const later = () => new Map<number, Step[]>([[seconds(1), [add(1, moving(), { autoplay: true }, large)]]])
  const side = (sizes: string[][], second: number) => +sizes[seconds(second)]![0]!.split('x')[0]!
  const fast = await run(true, seconds(3), later(), { cost: (_, pixels) => pixels / 1e6 })
  const first = +fast.sizes.slice(seconds(1)).flat().find((size) => +size.split('x')[0]! > 1)!.split('x')[0]!
  expect(first ** 2).toBeLessThan(2_100_000)
  expect(side(fast.sizes, 2.5)).toBe(large)
  const slow = await run(true, seconds(6), later(), { cost: (_, pixels) => pixels / 4e4 })
  expect(side(slow.sizes, 5.9) ** 2).toBeLessThan(1_500_000)
})

test('keeps all pixels where the device keeps up, for single dear frames, and where it is told to', async () => {
  let n = 0
  for (const [cost, options] of [[dear(12), {}], [() => (++n % 60 ? 5 : 30), {}], [dear(25), { adaptiveResolution: false }]] as const) {
    const { sizes } = await run(true, seconds(15), one(options), { cost })
    expect(new Set(sizes.slice(2).flat())).toEqual(new Set([FULL]))
  }
})

test('gets all pixels back when the device can keep up again, and tries ever less often while it cannot', async () => {
  let now = 0
  const cost = (_: number, pixels: number) => dear(now++ < 1500 ? 17 : 6)(0, pixels)
  const { sizes } = await run(true, seconds(60), one(), { cost })
  const changes = sizes.flat().flatMap((size, i, all) => (size !== all[i - 1] ? [i] : []))
  // The first is the canvas itself. Then down, and up and down for each try.
  const downs = changes.slice(1).filter((_, i) => !(i & 1))
  const gaps = downs.slice(1).map((it, i) => it - downs[i]!)
  expect(gaps.length).toBeGreaterThan(1)
  expect(gaps.length).toBeLessThan(4)
  for (let i = 1; i < gaps.length; i++) expect(gaps[i]).toBeGreaterThan(gaps[i - 1]! * 1.5)
  expect(sizes.at(-1)).toEqual([FULL])
})

test('whatever stands still has all pixels: paused, at the end, and where nothing moves', async () => {
  const paused = at(one(), 3, (post) => post([Op.Command, 1, Cmd.Pause]))
  at(paused, 4, (post) => post([Op.Command, 1, Cmd.Play]))
  const { sizes, last, events } = await run(true, seconds(5), paused, { cost: dear(25) })
  expect(sizes[seconds(3) - 2]).toEqual(['140x140'])
  expect(sizes[seconds(3) + 3]).toEqual([FULL])
  expect(sizes[seconds(4) - 2]).toEqual([FULL])
  // It is known already.
  expect(sizes[seconds(4) + 15]).toEqual(['140x140'])
  expect(events.flat().filter((e) => e[1] === 'error')).toEqual([])
  expect(last[0]!.some(Boolean)).toBe(true)

  const ended = await run(true, seconds(9), one({}, moving(300)), { cost: dear(25) })
  expect(ended.sizes[seconds(5)]).toEqual(['140x140'])
  expect(ended.events.flat().filter((e) => e[1] === 'complete')).toHaveLength(1)
  expect(ended.sizes.at(-1)).toEqual([FULL])
  // What it shows at the end is what it shows without any of this.
  const plain = await run(true, seconds(9), one({ adaptiveResolution: false }, moving(300)))
  expect(ended.last).toEqual(plain.last)

  // Half of the file is a pause.
  const resting = await run(true, seconds(9), one({ loop: true }, moving(500, 250)), { cost: dear(25) })
  expect(resting.sizes[seconds(4.5)]).toEqual(['140x140'])
  expect(resting.sizes[seconds(7)]).toEqual([FULL])
})

test('what moves does not count as standing still where its frames take longer than that', async () => {
  // 690 ms with all pixels, which it gets before that is known.
  const { sizes } = await run(true, seconds(20), new Map([[1, [add(1, moving(), { autoplay: true }, 2200)]]]), { cost: (_, pixels) => pixels / 7000 })
  const sides = sizes.flat().map((size) => +size.split('x')[0]!)
  expect(Math.max(...sides)).toBe(2200)
  expect(sides.at(-1)!).toBeLessThan(1600)
})

test('every animation gives up sharpness before one draws less often', async () => {
  const two = new Map([[1, [add(1, moving(), { autoplay: true }, SIDE), add(2, moving(5001), { autoplay: true }, SIDE)]]])
  const seen = await run(true, seconds(15), two, { cost: dear(12) })
  for (const id of [0, 1]) expect(usual(seen.sizes.map((all) => [all[id]!]), 5)).not.toBe(FULL)
  for (const id of [1, 2]) expect(frames(seen, id, 5, 15)).toBeGreaterThan(46)

  const heavy = await run(true, seconds(15), one(), { cost: dear(45) })
  expect(usual(heavy.sizes, 5)).toBe('140x140')
  expect(frames(heavy, 1, 5, 15)).toBeGreaterThan(24)
})

test('stays sharp where it is not the pixels that take the time', async () => {
  const { sizes } = await run(true, seconds(60), one(), { cost: () => 22 })
  expect(usual(sizes, 25)).toBe(FULL)
})

test('keeps its shape and place at every size', async () => {
  for (const [w, h] of [[200, 200], [333, 187], [411, 96], [97, 640]] as const) {
    const steps = one({ fit: 'fill' })
    steps.get(1)!.push((post) => post([Op.Size, 1, w, h, 1]))
    const { sizes } = await run(true, seconds(8), steps, { cost: (_, pixels) => (25 * pixels) / (w * h) })
    const [a, b] = usual(sizes, 3).split('x').map(Number) as [number, number]
    expect(a / w).toBeLessThan(0.8)
    expect(a / w).toBeGreaterThan(0.69)
    // The browser stretches it over the same box. Nothing is off by more than a quarter of a pixel of the screen.
    expect(Math.abs((a / w) * h - b) * (h / b)).toBeLessThan(0.25)
  }
})
