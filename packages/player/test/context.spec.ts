/** Which kind of canvas the worker asks for: one for the processor or the default. */
import { Op } from '../src/protocol.ts'
import { add, colored, run, type parts, type PlayerOptions, type Step } from './display.ts'
import { expect, test } from './helpers.ts'

const safari = 'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15'
const mac = `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${safari}`
const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const browsers: [name: string, platform: string, agent: string, small: boolean, large: boolean][] = [
  ['Safari on a Mac', 'MacIntel', mac, true, false],
  ['Safari on an iPad', 'iPad', mac, true, false],
  ['Safari on an iPhone', 'iPhone', `${iphone} Version/27.2 Mobile/15E148 Safari/604.1`, true, false],
  ['Chrome on an iPhone', 'iPhone', `${iphone} CriOS/149.0.0.0 Mobile/15E148 Safari/604.1`, true, false],
  ['Firefox on an iPhone', 'iPhone', `${iphone} FxiOS/151.0 Mobile/15E148 Safari/605.1.15`, true, false],
  ['WebKitGTK', 'Linux x86_64', `Mozilla/5.0 (X11; Linux x86_64) ${safari}`, true, true],
  ['WebKitGTK that calls itself a Mac', 'Linux x86_64', mac, true, true],
  ['Chrome on Linux', 'Linux x86_64', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36', false, false],
  ['Chrome on Android', 'Linux armv81', 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Mobile Safari/537.36', false, false],
  ['Firefox on Linux', 'Linux x86_64', 'Mozilla/5.0 (X11; Linux x86_64; rv:151.0) Gecko/20100101 Firefox/151.0', false, false],
]

/** The worker as it is in another browser. */
async function as(name: string): Promise<typeof parts> {
  const [, platform, userAgent] = browsers.find((it) => it[0] === name)!
  const before = Object.getOwnPropertyDescriptor(globalThis, 'navigator')!
  try {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { platform, userAgent } })
    return await import(`${new URL('.build/parts.js', import.meta.url)}?${encodeURIComponent(name)}`)
  } finally {
    Object.defineProperty(globalThis, 'navigator', before)
  }
}

const one = (size: number, options: PlayerOptions = {}) => new Map<number, Step[]>([[1, [add(1, colored, options, size)]]])

for (const [name, , , small, large] of browsers) {
  test(`${name} gets the kind of canvas that is best there`, async () => {
    const worker = await as(name)
    // 1440 is just 2 megapixels.
    for (const [size, cpu] of [[120, small], [1440, small], [1460, large], [2560, large]] as const) {
      expect((await run(true, 4, one(size), { worker })).cpu, `${size}`).toEqual([[cpu]])
    }
  })
}

test('the size with all pixels decides, not the one it begins with', async () => {
  const worker = await as('Safari on a Mac')
  const moving = await run(true, 4, one(2200, { autoplay: true }), { worker })
  expect(Number(moving.sizes.at(-1)![0]!.split('x')[0]) ** 2).toBeLessThan(2_100_000)
  expect(moving.cpu).toEqual([[false]])
  expect((await run(true, 4, one(2200, { adaptiveResolution: false }), { worker })).cpu).toEqual([[false]])
  expect((await run(true, 4, one(2200, { maxPixels: 1e6 }), { worker })).cpu).toEqual([[true]])
})

test('a canvas keeps its kind when its size changes, and one for the processor stays at 2 megapixels', async () => {
  // A card that opens and closes again.
  const card = async (name: string, options: PlayerOptions = {}, small = 300) => {
    const steps = one(small, { autoplay: true, ...options })
    for (const [i, size] of [[10, 1100], [12, 1600], [14, 1700], [44, small]] as const) steps.set(i, [(post) => post([Op.Size, 1, size, size, 1])])
    const { cpu, sizes, flashes } = await run(true, 48, steps, { worker: await as(name), cost: () => 1 })
    expect(flashes).toBe(0)
    expect(cpu[0]).toHaveLength(1)
    expect(sizes.at(-1)).toEqual([`${small}x${small}`])
    return { cpu: cpu[0]![0], sizes: [...new Set(sizes.slice(10, 42).flat())].map((size) => Number(size.split('x')[0])) }
  }
  expect(await card('Safari on a Mac')).toEqual({ cpu: true, sizes: [1100, 1440] })
  expect(await card('Safari on a Mac', { maxPixels: 1e6 })).toEqual({ cpu: true, sizes: [1000] })
  // This one is to have all pixels, whatever that costs.
  expect(await card('Safari on a Mac', { adaptiveResolution: false })).toEqual({ cpu: true, sizes: [1100, 1600, 1700] })
  expect(await card('Safari on a Mac', { adaptiveResolution: false }, 1500)).toMatchObject({ cpu: false })
  expect(await card('Chrome on Linux')).toEqual({ cpu: false, sizes: [1100, 1600, 1700] })
})
