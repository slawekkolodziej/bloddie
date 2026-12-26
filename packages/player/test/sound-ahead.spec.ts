/** What sound does over time, by every sample that comes out of the page. */
import type { Page } from '@playwright/test'
import { listen, sounding, tape, tick, tone, zip } from './chirp.ts'
import { apart, envelope, play, taped, ticks, waves } from './ear.ts'
import { expect, test, type Stand } from './helpers.ts'

// These need the machine for themselves for some seconds, and more so than others: a stutter is what they look for. And
// about one in fifty times WebKitGTK crashes when a page with an AudioWorklet is busy, also without a player on it.
test.describe.configure({ retries: 2 })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(listen)
  await page.addInitScript(tape)
})

/** Until there is sound, and then from now on. */
async function record(page: Page) {
  await expect.poll(() => page.evaluate(() => window.heard().level), { timeout: 10_000 }).toBeGreaterThan(0.1)
  await page.evaluate(() => window.record())
}
/** As a page that does something for so long. */
const block = (page: Page, ms: number) =>
  page.evaluate((ms) => {
    const end = performance.now() + ms
    while (performance.now() < end);
  }, ms)

const steady = (tape: Awaited<ReturnType<typeof taped>>, least = 0.45, most = 0.55) => {
  const all = envelope(tape)
  return all.map((level, i) => [i * 2, level] as const).filter(([, level]) => level < least || level > most)
}

/** Ticks that begin every `every` frames of 60 a second, each in a layer of its own as one would write a drum. */
const drums = (count: number, every: number, more: object = {}) => ({
  ...sounding(tick(), ...Array.from({ length: 40 }, (_, voice) => {
    const hits = Array.from({ length: Math.ceil((count - voice) / 40) }, (_, i) => (voice + i * 40) * every)
    // Each jumps back to the start of the sound: as many notes.
    return { ip: 0, op: count * every, tm: { a: 1, k: hits.flatMap((t) => [{ t, s: [0], i: { x: [1], y: [1] }, o: { x: [0], y: [0] } }, { t: t + 3, s: [0.05], h: 1 }]) } }
  })),
  op: count * every, ...more,
})

test('a loop goes on without a gap, also while the page is busy', async ({ stand, page }) => {
  await play(stand, { ...sounding(tone(2), { op: 120 }), op: 120 }, { loop: true })
  await record(page)
  // The very first sound can begin some samples late.
  await page.waitForTimeout(2500)
  await page.evaluate(() => window.record())
  await block(page, 3200)
  await page.waitForTimeout(500)
  const tape = await taped(page)
  expect(tape.wave.length / tape.rate).toBeGreaterThan(3.5)
  expect(steady(tape)).toEqual([])
  // Nor is a wave longer or shorter where it begins again, but for a few samples.
  for (const [at, hertz] of waves(tape)) expect(Math.abs(hertz - 440), `${at} s`).toBeLessThan(440 * 0.06)
})

test('thousands of sounds are planned a few seconds ahead, and all of them come in time', async ({ stand, page }) => {
  test.setTimeout(60_000)
  await play(stand, drums(3600, 6), { loop: true })
  await record(page)
  const began = await page.evaluate(() => performance.now())
  // Those of a first try may just be ending.
  await expect.poll(() => page.evaluate(() => window.given.open)).toBeLessThan(120)
  await page.waitForTimeout(5500)
  await block(page, 3000)
  await page.waitForTimeout(3500)
  const passed = await page.evaluate((began) => (performance.now() - began) / 1000, began)
  const tape = await taped(page)
  expect(Math.abs(tape.wave.length / tape.rate / passed - 1)).toBeLessThan(0.03)
  // It may have begun to listen in the middle of one.
  const found = ticks(tape).slice(1)
  expect(found.length).toBeGreaterThan(115)
  const gaps = found.slice(1).map((at, i) => at - found[i]!)
  // While it makes up for a late start they are 1% closer.
  expect(Math.max(...gaps)).toBeLessThan(0.1015)
  expect(Math.min(...gaps)).toBeGreaterThan(0.0975)
  const { all, open } = await page.evaluate(() => ({ ...window.given, open: window.given.open }))
  expect(open).toBeLessThan(120)
  expect(all).toBeLessThan(400)
})

test('a page can slow down what plays like a record, and speed it up again', async ({ stand, page }) => {
  await play(stand, { ...sounding(tone(20), { op: 1200 }), op: 1200 }, { loop: true })
  await record(page)
  const before = await page.evaluate(() => window.given.all)
  const glide = (from: number, to: number, ms: number) =>
    page.evaluate(
      ([from, to, ms]) =>
        new Promise<void>((done) => {
          const start = performance.now()
          const step = () => {
            const part = Math.min(1, (performance.now() - start) / ms!)
            window.players[0]!.setSpeed(from! + (to! - from!) * part)
            part < 1 ? requestAnimationFrame(step) : done()
          }
          step()
        }),
      [from, to, ms],
    )
  await glide(1, 0.25, 1500)
  await page.waitForTimeout(500)
  await glide(0.25, 1, 700)
  await page.waitForTimeout(700)
  const tape = await taped(page)
  expect(await page.evaluate(() => window.given.all)).toBe(before)
  // Slow waves have no peak in every 2 ms.
  const slow = envelope(tape).map((_, i, all) => Math.max(...all.slice(Math.max(0, i - 3), i + 4)))
  expect(Math.min(...slow)).toBeGreaterThan(0.45)
  expect(Math.max(...slow)).toBeLessThan(0.55)
  const all = waves(tape)
  expect(Math.min(...all.map(([, hertz]) => hertz))).toBeLessThan(440 * 0.27)
  // No step is one that somebody would hear as such.
  const steps = all.slice(1).map(([at, hertz], i) => [at, hertz / all[i]![1]] as const).filter(([, step]) => Math.abs(step - 1) > 0.2)
  expect(steps).toEqual([])
  expect(Math.abs(all.at(-1)![1] / 440 - 1)).toBeLessThan(0.025)
})

test('after a change of speed the sound is where the picture is', async ({ stand, page }) => {
  await play(stand, sounding(), { loop: true })
  await record(page)
  const before = await page.evaluate(() => window.given.all)
  for (const speed of [0.5, 0.8, 1.6, 1]) {
    await page.evaluate((speed) => window.players[0]!.setSpeed(speed), speed)
    await page.waitForTimeout(400)
    let off = 1
    // Not at the seam, where the ear hears both ends.
    await expect.poll(async () => (off = Math.abs(await apart(page, speed)))).toBeLessThan(0.09 * Math.max(1, speed))
  }
  expect(await page.evaluate(() => window.given.all) - before).toBeLessThan(30)
})

/** A pad: one state, which an event enters again. */
const pad = (more: object) => {
  const segment = { type: 'PlaybackState', name: 'p', animation: '', segment: 'pad', autoplay: true, transitions: [{ type: 'Transition', toState: 'p', guards: [{ type: 'Event', inputName: 'hit' }] }], ...more }
  return zip({
    'manifest.json': JSON.stringify({ version: '2', generator: 'x', animations: [{ id: 'a' }], stateMachines: [{ id: 'm' }] }),
    'a/a.json': JSON.stringify({ ...sounding(tick(), { ip: 60, op: 120, st: 60 }), markers: [{ cm: 'pad', tm: 60, dr: 60 }] }),
    's/m.json': JSON.stringify({ initial: 'p', inputs: [{ type: 'Event', name: 'hit' }], states: [segment] }),
  })
}
async function hit(stand: Stand, page: Page, file: Buffer) {
  await stand.open({ real: true })
  await page.evaluate(async (file) => {
    const canvas = document.body.appendChild(document.createElement('canvas'))
    canvas.style.cssText = 'width:100px;height:100px'
    const src = Uint8Array.from(atob(file), (it) => it.charCodeAt(0))
    window.players.push(new window.bloddie.Player(canvas, { src, sound: true, stateMachine: true }))
  }, file.toString('base64'))
  // Its first tick is easily missed.
  await expect.poll(() => page.evaluate(() => window.given.all)).toBeGreaterThan(0)
  await page.waitForTimeout(1300)
  await page.evaluate(() => window.record())
  await page.evaluate(async () => {
    for (let i = 0; i < 6; i++) {
      window.players[0]!.stateMachineFireEvent('hit')
      await new Promise((done) => setTimeout(done, 150))
    }
  })
  return ticks(await taped(page))
}

test('a state that is entered again goes on, unless it says where to begin', async ({ stand, page }) => {
  expect((await hit(stand, page, pad({ entryActions: [{ type: 'SetFrame', value: 60 }] }))).length).toBe(6)
  // As dotlottie-web does it, too: the first is heard, as it was over, and the others change nothing.
  expect((await hit(stand, page, pad({}))).length).toBe(1)
})

test('states whose segments follow each other sound like one', async ({ stand, page }) => {
  const names = Array.from({ length: 8 }, (_, i) => `p${i}`)
  const file = zip({
    'manifest.json': JSON.stringify({ version: '2', generator: 'x', animations: [{ id: 'a' }], stateMachines: [{ id: 'm' }] }),
    'a/a.json': JSON.stringify({ ...sounding(tone(4)), markers: names.map((cm, i) => ({ cm, tm: i * 30, dr: 30 })) }),
    's/m.json': JSON.stringify({
      initial: 'p0', inputs: [{ type: 'Event', name: 'over' }],
      states: names.map((name, i) => ({ type: 'PlaybackState', name, animation: '', segment: name, autoplay: true, transitions: names[i + 1] ? [{ type: 'Transition', toState: names[i + 1], guards: [{ type: 'Event', inputName: 'over' }] }] : [] })),
      interactions: names.map((stateName) => ({ type: 'OnComplete', stateName, actions: [{ type: 'Fire', inputName: 'over' }] })),
    }),
  })
  await stand.open({ real: true })
  await page.evaluate((file) => {
    const canvas = document.body.appendChild(document.createElement('canvas'))
    canvas.style.cssText = 'width:100px;height:100px'
    window.players.push(new window.bloddie.Player(canvas, { src: Uint8Array.from(atob(file), (it) => it.charCodeAt(0)), sound: true, stateMachine: true }))
  }, file.toString('base64'))
  await record(page)
  await page.waitForTimeout(2500)
  const tape = await taped(page)
  expect(steady(tape)).toEqual([])
})

test('states that are slower and slower keep the place and what sounds', async ({ stand, page }) => {
  const speeds = [1, 0.85, 0.7, 0.5, 0.35, 0.2]
  const file = zip({
    'manifest.json': JSON.stringify({ version: '2', generator: 'x', animations: [{ id: 'a' }], stateMachines: [{ id: 'm' }] }),
    'a/a.json': JSON.stringify({ ...sounding(tone(20), { op: 1200 }), op: 1200, markers: [{ cm: 'all', tm: 0, dr: 1200 }] }),
    's/m.json': JSON.stringify({
      initial: 's0', inputs: [{ type: 'Event', name: 'tired' }],
      states: speeds.map((speed, i) => ({ type: 'PlaybackState', name: `s${i}`, animation: '', segment: 'all', autoplay: true, loop: true, speed, transitions: speeds[i + 1] ? [{ type: 'Transition', toState: `s${i + 1}`, guards: [{ type: 'Event', inputName: 'tired' }] }] : [] })),
    }),
  })
  await stand.open({ real: true })
  await page.evaluate((file) => {
    const canvas = document.body.appendChild(document.createElement('canvas'))
    canvas.style.cssText = 'width:100px;height:100px'
    window.players.push(new window.bloddie.Player(canvas, { src: Uint8Array.from(atob(file), (it) => it.charCodeAt(0)), sound: true, stateMachine: true }))
  }, file.toString('base64'))
  await record(page)
  const before = await page.evaluate(() => window.given.all)
  for (const _ of speeds.slice(1)) {
    await page.evaluate(() => window.players[0]!.stateMachineFireEvent('tired'))
    await page.waitForTimeout(250)
  }
  await page.waitForTimeout(300)
  const tape = await taped(page)
  expect(await page.evaluate(() => window.given.all)).toBe(before)
  const loud = envelope(tape).map((_, i, all) => Math.max(...all.slice(Math.max(0, i - 4), i + 5)))
  expect(Math.min(...loud)).toBeGreaterThan(0.45)
  expect(Math.abs(waves(tape).at(-1)![1] / 88 - 1)).toBeLessThan(0.025)
})

test('after the last of some loops it is quiet', async ({ stand, page }) => {
  await play(stand, { ...sounding(tone(1), { op: 60 }), op: 60 }, { loop: 4 })
  await record(page)
  await page.waitForTimeout(4500)
  const tape = await taped(page)
  const all = envelope(tape)
  const end = all.findIndex((level) => level < 0.45)
  expect(end * 0.002).toBeGreaterThan(2)
  expect(end * 0.002).toBeLessThan(4.1)
  expect(Math.max(...all.slice(end + 30))).toBeLessThan(0.01)
})
