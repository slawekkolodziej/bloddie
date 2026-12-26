/** Sound with an output that takes long, as wireless headphones do: what the page renders has to be ahead of the picture by that. */
import type { Page } from '@playwright/test'
import { listen, sounding, tape, tick } from './chirp.ts'
import { envelope, play, taped, ticks, waves } from './ear.ts'
import { expect, test } from './helpers.ts'

declare global {
  interface Window {
    /** Seconds that the browser says the output takes, or 0 while it does not know. */
    takes: number
    /** Every frame, and when it was shown. */
    shots: [number, number][]
    /** What to add to the clock of the page for that of the context. */
    clock: number
  }
}

// As in sound-ahead.spec.ts.
test.describe.configure({ retries: 2 })

/** `stamp`: the browser is one that only has `getOutputTimestamp`. */
const fake = ({ stamp, takes }: { stamp: boolean; takes: number }) => {
  window.takes = takes
  Object.defineProperty(AudioContext.prototype, 'outputLatency', { get: () => (stamp ? undefined : window.takes) })
  AudioContext.prototype.getOutputTimestamp = function () {
    return { contextTime: this.currentTime - window.takes, performanceTime: performance.now() - (window.takes ? 0.001 : -1) }
  }
  const Real = AudioContext
  window.clock = -Infinity
  window.AudioContext = class extends Real {
    constructor() {
      super()
      setInterval(() => this.state === 'running' && (window.clock = Math.max(window.clock, this.currentTime - performance.now() / 1000)), 5)
    }
  }
}

async function start(page: Page, how: Parameters<typeof fake>[0]) {
  await page.addInitScript(listen)
  await page.addInitScript(tape)
  await page.addInitScript(fake, how)
}

/** Begins at the first frame, with the recorder on. */
async function again(page: Page) {
  await expect.poll(() => page.evaluate(() => window.given.all), { timeout: 10_000 }).toBeGreaterThan(0)
  await page.evaluate(async () => {
    const [player] = window.players
    window.shots = []
    player!.on('frame', (frame) => window.shots.push([frame, performance.now()]))
    player!.pause()
    await new Promise((done) => setTimeout(done, 200))
    player!.seek(0)
    await window.record()
    window.shots = []
    player!.play()
  })
}

/** Where the first frame of the file would have been, on the clock of the context, for frames shown since. */
const begun = (page: Page) => page.evaluate(() => window.clock + Math.min(...window.shots.filter(([frame], i, all) => i && frame > all[i - 1]![0]).map(([frame, time]) => time / 1000 - frame / 60)))

/** At which second, by the clock of the context, the sound was how far behind the picture, for an output that takes so long. */
async function behind(page: Page, takes: number) {
  const it = await taped(page)
  const first = await begun(page)
  // Where two sounds fade into each other there is no pitch.
  return waves(it, 2500).flatMap(([at, hertz]) => (hertz > 380 && hertz < 2000 ? [[it.start + at, it.start + at - first + takes - (hertz - 400) / 400] as const] : []))
}
const worst = (all: (readonly [number, number])[]) => all.map(([, off]) => Math.abs(off)).sort((a, b) => a - b)[Math.floor(all.length * 0.98)]!

for (const stamp of [false, true]) {
  const from = stamp ? 'getOutputTimestamp' : 'outputLatency'

  test(`a sound begins where it belongs when the output takes 200 ms, says ${from}`, async ({ stand, page }) => {
    await start(page, { stamp, takes: 0.2 })
    await play(stand, sounding())
    await again(page)
    await page.waitForTimeout(1500)
    const all = await behind(page, 0.2)
    expect(all.length).toBeGreaterThan(500)
    expect(worst(all)).toBeLessThan(0.03)
  })

  test(`headphones that come and go while it plays are one jump each, says ${from}`, async ({ stand, page }) => {
    await start(page, { stamp, takes: 0.04 })
    await play(stand, sounding())
    await again(page)
    await page.waitForTimeout(700)
    for (const next of [0.24, 0.04]) {
      const before = await page.evaluate((next) => ((window.takes = next), window.given.all), next)
      await page.waitForTimeout(1200)
      const now = await page.evaluate(() => window.clock + performance.now() / 1000)
      const all = await behind(page, next)
      // Right again within a second.
      expect(worst(all.filter(([at]) => at > now - 0.25))).toBeLessThan(0.03)
      expect((await page.evaluate(() => window.given.all)) - before).toBe(1)
    }
    // Without a hole, or louder than either.
    const level = envelope(await taped(page)).slice(0, -20).map((_, i, all) => Math.max(...all.slice(Math.max(0, i - 7), i + 8)))
    expect(Math.min(...level.slice(level.findIndex((it) => it > 0.4)))).toBeGreaterThan(0.1)
    expect(Math.max(...level)).toBeLessThan(0.75)
  })
}

test('a latency that is known only later is one jump', async ({ stand, page }) => {
  await start(page, { stamp: true, takes: 0 })
  await play(stand, sounding())
  await again(page)
  await page.waitForTimeout(1000)
  const before = await page.evaluate(() => ((window.takes = 0.2), window.given.all))
  await page.waitForTimeout(1000)
  const now = await page.evaluate(() => window.clock + performance.now() / 1000)
  expect(worst((await behind(page, 0.2)).filter(([at]) => at > now - 0.4))).toBeLessThan(0.03)
  expect((await page.evaluate(() => window.given.all)) - before).toBe(1)
})

test('after a pause of the hardware the latency is known from before', async ({ stand, page }) => {
  await start(page, { stamp: false, takes: 0.2 })
  await play(stand, sounding())
  await again(page)
  await page.waitForTimeout(500)
  await page.evaluate(async () => {
    window.players[0]!.pause()
    await new Promise((done) => setTimeout(done, 1600))
    // As in Chrome.
    window.takes = 0
    window.clock = -Infinity
    window.players[0]!.seek(0)
    window.players[0]!.play()
    window.shots = []
    setTimeout(() => (window.takes = 0.2), 120)
  })
  const before = await page.evaluate(() => window.given.all)
  await page.waitForTimeout(900)
  const now = await page.evaluate(() => window.clock + performance.now() / 1000)
  const all = (await behind(page, 0.2)).filter(([at]) => at > now - 0.8)
  expect(all.length).toBeGreaterThan(200)
  // There was one look at the clock, which can be late.
  expect(worst(all)).toBeLessThan(0.12)
  // The hardware begins to run, and the picture: nobody hears two.
  expect((await page.evaluate(() => window.given.all)) - before).toBeLessThan(3)
})

test('a drum that begins with the picture is heard whole, and all after it in time', async ({ stand, page }) => {
  await start(page, { stamp: false, takes: 0.2 })
  await play(stand, sounding(tick(), ...[0, 60, 75, 120].map((ip) => ({ ip, op: ip + 10, st: ip }))))
  await again(page)
  await page.waitForTimeout(2600)
  const it = await taped(page)
  const first = await begun(page)
  const found = ticks(it).map((at) => it.start + at - first + 0.2)
  expect(found.length).toBe(4)
  expect(found[0]!).toBeGreaterThan(0.05)
  expect(found[0]!).toBeLessThan(0.4)
  for (const [i, at] of [[1, 1], [2, 1.25], [3, 2]] as const) expect(Math.abs(found[i]! - at)).toBeLessThan(0.03)
})

test('a page that slows down gets one jump at the end, as nobody can take back what is on its way', async ({ stand, page }) => {
  await start(page, { stamp: false, takes: 0.25 })
  await play(stand, sounding())
  await again(page)
  await page.waitForTimeout(400)
  const before = await page.evaluate(() => window.given.all)
  await page.evaluate(async () => {
    const start = performance.now()
    for (let part = 0; part < 1; ) {
      await new Promise(requestAnimationFrame)
      part = Math.min(1, (performance.now() - start) / 1000)
      window.players[0]!.setSpeed(1 - part * 0.75)
    }
    window.shots = []
  })
  await page.waitForTimeout(1500)
  const it = await taped(page)
  const [now, first] = await page.evaluate(() => [window.clock + performance.now() / 1000, window.clock + Math.min(...window.shots.slice(2).map(([frame, time]) => time / 1000 - frame / 15))])
  const off = waves(it).filter(([at]) => it.start + at > now! - 0.6).map(([at, hertz]) => [at, (it.start + at - first! + 0.25) / 4 - (hertz / 0.25 - 400) / 400] as const)
  expect(off.length).toBeGreaterThan(50)
  // Seconds of the file, of which four go by in one.
  expect(worst(off) * 4).toBeLessThan(0.13)
  expect((await page.evaluate(() => window.given.all)) - before).toBeLessThan(2)
})
