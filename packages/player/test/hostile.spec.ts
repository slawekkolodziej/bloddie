/** Files that ask for too much, and a page that runs out of memory. The animations next to them must not notice. */
import { hostile } from './hostile.ts'
import { expect, test, type Stand } from './helpers.ts'

const k = (value: unknown) => ({ a: 0, k: value })
/** A green box that turns. */
const healthy = {
  v: '5.7.0', fr: 60, ip: 0, op: 6000, w: 100, h: 100, assets: [],
  layers: [{
    ty: 4, ip: 0, op: 6000, st: 0,
    ks: { o: k(100), p: k([50, 50]), a: k([0, 0]), s: k([100, 100]), r: { a: 1, k: [{ t: 0, s: [0], i: { x: [1], y: [1] }, o: { x: [0], y: [0] } }, { t: 6000, s: [36000] }] } },
    shapes: [{ ty: 'rc', p: k([0, 0]), s: k([60, 60]), r: k(0) }, { ty: 'fl', c: k([0, 1, 0]), o: k(100) }],
  }],
}
const GREEN = [0, 255, 0, 255]
const MB = 2 ** 20

/** Adds the healthy one, and notes when it shows which frame. */
async function open(stand: Stand) {
  await stand.add({ src: healthy, autoplay: true })
  await stand.waitFor('ready')
  await stand.page.evaluate(() => {
    const seen: [number, number][] = ((window as any).seen = [])
    window.players[0]!.on('frame', (frame) => seen.push([performance.now(), frame]))
  })
  await expect.poll(() => stand.page.evaluate(() => (window as any).seen.length)).toBeGreaterThan(5)
}

/** Its frames so far: the longest wait for one in milliseconds, and whether it ever went back. */
const seen = (stand: Stand) =>
  stand.page.evaluate(() => {
    const all: [number, number][] = (window as any).seen
    const steps = all.slice(1).map(([time, frame], i) => [time - all[i]![0], frame - all[i]![1]] as const)
    return { frames: all.length, longest: Math.max(...steps.map(([time]) => time)), back: steps.some(([, frame]) => frame < 0) }
  })

for (const [name, src] of Object.entries(hostile)) {
  test(`${name} leave the others playing`, async ({ stand }) => {
    test.setTimeout(60_000)
    await stand.open({ real: true })
    await open(stand)
    await stand.add({ src, autoplay: true, loop: true }, { top: 100, size: 300 })
    await stand.waitFor('ready', 1)
    const before = (await seen(stand)).frames
    await expect.poll(async () => (await seen(stand)).frames, { timeout: 30_000 }).toBeGreaterThan(before + 30)
    const { longest, back } = await seen(stand)
    const { memory } = await stand.stats()
    const warnings = await stand.page.evaluate(() => window.players[1]!.info!.warnings)
    console.log(name, Math.round(longest), Math.round(memory / MB), warnings)
    expect(await stand.events('error')).toEqual([])
    expect(back).toBe(false)
    expect(memory).toBeLessThan(400 * MB)
    if (!name.startsWith('expressions')) expect(warnings).toContain('Too much to draw: part of it was left out')
    expect(await stand.pixel()).toEqual(GREEN)
  })
}

test('memory grows as it is needed, up to a maximum', async ({ stand }) => {
  await stand.open({ real: true })
  await stand.add({ src: healthy })
  await stand.waitFor('ready')
  expect((await stand.stats()).memory).toBeLessThan(4 * MB)
  await stand.add({ src: healthy, maxPixels: 1e8 }, { top: 100, size: 3000 })
  await expect.poll(async () => (await stand.stats()).memory).toBeGreaterThan(34 * MB)
  await expect.poll(() => stand.pixel(1), { timeout: 15_000 }).toEqual(GREEN)
  await expect.poll(() => stand.pixel()).toEqual(GREEN)
})

// `little` is the engine with a third of the memory, so that the browser itself does not run short here.
for (const what of ['a canvas', 'a file'] as const) {
  test(`${what} that needs more memory than there is gives an error, and the others go on where they were`, async ({ stand, page }) => {
    test.setTimeout(60_000)
    await stand.open({ real: true })
    await page.evaluate(() => window.bloddie.configure({ wasmUrl: '/little/engine.wasm' }))
    await open(stand)
    if (what === 'a canvas') for (let i = 1; i < 4; i++) await stand.add({ src: healthy, maxPixels: 1e8 }, { top: 100 * i, size: 5000 })
    else {
      // One after the other, since each takes much more while it is read than after that.
      await page.evaluate(async () => {
        const points = `[${'[1,2],'.repeat(8e5)}[1,2]]`
        const src = `{"v":"5.7.0","fr":60,"ip":0,"op":60,"w":9,"h":9,"layers":[{"ty":4,"ip":0,"op":60,"ks":{},"shapes":[{"ty":"sh","ks":{"a":0,"k":{"i":${points},"o":${points},"v":${points}}}}]}]}`
        for (let i = 1, failed = false; !failed; i++) {
          const player = new window.bloddie.Player(document.body.appendChild(document.createElement('canvas')), { src })
          window.players.push(player)
          await new Promise<void>((done) => {
            player.on('ready', () => done())
            player.on('error', ({ message }) => {
              window.events.push([i, 'error', message])
              failed = true
              done()
            })
          })
        }
      })
    }
    await expect.poll(async () => (await stand.events('error')).length, { timeout: 30_000 }).toBe(1)
    expect((await stand.events('error'))[0]![2]).toBe('The animation needs too much memory')
    const { frames } = await seen(stand)
    await expect.poll(async () => (await seen(stand)).frames, { timeout: 30_000 }).toBeGreaterThan(frames + 30)
    const { back, longest } = await seen(stand)
    console.log(what, longest, (await stand.stats()).memory / MB)
    expect(back).toBe(false)
    expect(await stand.pixel()).toEqual(GREEN)
    // There is room for another one again.
    const last = await stand.add({ src: { ...healthy, nm: 'another' } }, { top: 500 })
    await expect.poll(() => stand.pixel(last)).toEqual(GREEN)
  })
}
