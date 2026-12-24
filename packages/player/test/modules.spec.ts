/** Parts of the engine that are downloaded only for files that need them. */
import { expect, test, type Stand } from './helpers.ts'

const plain = '/corpus/android/lottiefiles/clock.json'
const cut = '/corpus/android/lottiefiles/a_mountain.json'
const shadow = '/corpus/android/lottiefiles/finish,done.json'

const wasm = (stand: Stand, folder = 'dist') =>
  stand.requests.filter((path) => path.startsWith(`/${folder}/`) && path.endsWith('.wasm')).map((path) => path.replace(/.*\/|\.wasm/g, '')).sort()

/** Opens the real worker with an engine from a folder of the test server that has something wrong with it. */
async function openWith(stand: Stand, folder: string) {
  await stand.open({ real: true })
  await stand.page.evaluate((folder) => window.bloddie.configure({ wasmUrl: `/${folder}/engine.wasm` }), folder)
}

test('a file without anything special loads the core and nothing else', async ({ stand, page }) => {
  await stand.open({ real: true })
  await stand.add({ src: plain, autoplay: true, loop: true })
  await stand.waitFor('ready')
  await expect.poll(async () => (await stand.stats()).renders).toBeGreaterThan(3)
  await page.waitForTimeout(200)
  expect(wasm(stand)).toEqual(['engine'])
  expect(stand.requests).not.toContain('/dist/images.js')
  expect(stand.requests).not.toContain('/dist/fonts.js')
})

test('a file loads exactly the module it needs, before its first frame', async ({ stand }) => {
  await stand.open({ real: true })
  await stand.add({ src: cut })
  expect((await stand.waitFor('ready')).warnings).toEqual([])
  expect(wasm(stand)).toEqual(['engine', 'shapes'])
})

test('an archive loads the module that unpacks it', async ({ stand }) => {
  await stand.open({ real: true })
  await stand.add({ src: '/corpus/android/Tests/ill_onb_processing_full.lottie' })
  await stand.waitFor('ready')
  expect(wasm(stand)).toContain('zip')
})

test('animations that need the same module share it', async ({ stand }) => {
  await stand.open({ real: true })
  for (let i = 0; i < 3; i++) await stand.add({ src: i < 2 ? cut : '/corpus/android/lottiefiles/coding_ape.json' }, { top: i * 100 })
  for (let i = 0; i < 3; i++) await stand.waitFor('ready', i)
  await stand.add({ src: cut }, { top: 300 })
  await stand.waitFor('ready', 3)
  expect(wasm(stand)).toEqual(['engine', 'shapes'])
})

test('without its module an animation plays with less in it, says so once, and leaves others alone', async ({ stand, page }) => {
  const console: string[] = []
  page.on('console', (message) => message.type() === 'warning' && console.push(message.text()))
  await openWith(stand, 'broken')
  await stand.add({ src: cut, autoplay: true, loop: true })
  await stand.add({ src: plain, autoplay: true, loop: true }, { top: 100 })
  expect((await stand.waitFor('ready', 0)).warnings).toEqual([expect.stringContaining('shapes.wasm could not be loaded')])
  expect((await stand.waitFor('ready', 1)).warnings).toEqual([])
  await expect.poll(async () => (await stand.during(300)).renders).toBeGreaterThan(5)
  expect((await stand.stats()).playing).toBe(2)
  expect(await stand.events('error')).toEqual([])
  // Not every browser passes on what a worker logs.
  expect(console.filter((text) => text.includes('shapes.wasm')).length).toBeLessThanOrEqual(1)
})

test('a failed module is tried again for the next animation', async ({ stand }) => {
  await openWith(stand, 'broken')
  await stand.add({ src: cut })
  await stand.waitFor('ready', 0)
  await stand.add({ src: cut }, { top: 100 })
  await stand.waitFor('ready', 1)
  // More often if the first guess failed before the engine asked.
  expect(wasm(stand, 'broken').filter((name) => name === 'shapes').length).toBeGreaterThanOrEqual(2)
})

test('an archive that cannot be unpacked is an error', async ({ stand }) => {
  await openWith(stand, 'broken')
  await stand.add({ src: '/corpus/android/Tests/ill_onb_processing_full.lottie' })
  expect(await stand.waitFor('error')).toContain('zip.wasm')
})

test('while a module is on its way everything else plays', async ({ stand }) => {
  await openWith(stand, 'slow')
  await stand.add({ src: plain, autoplay: true, loop: true })
  await stand.waitFor('ready', 0)
  await stand.add({ src: shadow, autoplay: true, loop: true }, { top: 100 })
  await expect.poll(() => wasm(stand, 'slow')).toContain('fx')
  expect((await stand.during(500)).renders).toBeGreaterThan(5)
  // Its first frame is a complete one, so it does not show anything yet.
  expect((await stand.events('ready')).length).toBe(1)
  expect((await stand.stats()).playing).toBe(1)
  await stand.waitFor('ready', 1)
  await expect.poll(async () => (await stand.stats()).playing).toBe(2)
})

test('a module of another build is refused', async ({ stand }) => {
  await openWith(stand, 'mixed')
  await stand.add({ src: cut, autoplay: true, loop: true })
  expect((await stand.waitFor('ready')).warnings).toEqual([expect.stringContaining('shapes.wasm could not be loaded')])
  await expect.poll(async () => (await stand.stats()).renders).toBeGreaterThan(3)
  expect(await stand.events('error')).toEqual([])
})

test('a slot can make a module necessary', async ({ stand, page }) => {
  await stand.open({ real: true })
  const still = (k: unknown) => ({ a: 0, k })
  const box = { i: [[0, 0], [0, 0], [0, 0], [0, 0]], o: [[0, 0], [0, 0], [0, 0], [0, 0]], v: [[40, 40], [60, 40], [60, 60], [40, 60]], c: true }
  const src = {
    v: '5.7.0', fr: 60, ip: 0, op: 60, w: 100, h: 100, assets: [], slots: { grow: { p: still(0) } },
    layers: [{
      ty: 1, ind: 1, ip: 0, op: 60, st: 0, sw: 100, sh: 100, sc: '#ff0000',
      ks: { o: still(100), r: still(0), p: still([50, 50, 0]), a: still([50, 50, 0]), s: still([100, 100, 100]) },
      hasMask: true, masksProperties: [{ mode: 'a', inv: false, pt: still(box), o: still(100), x: { ...still(0), sid: 'grow' } }],
    }],
  }
  await stand.add({ src })
  await stand.waitFor('ready')
  const side = () => page.evaluate(() => {
    const { canvas } = window.players[0]!
    const copy = new OffscreenCanvas(1, 1).getContext('2d')!
    copy.drawImage(canvas, canvas.width * 0.32, canvas.height * 0.5, 1, 1, 0, 0, 1, 1)
    return copy.getImageData(0, 0, 1, 1).data[3]
  })
  await expect.poll(() => stand.pixel()).toEqual([255, 0, 0, 255])
  expect(await side()).toBe(0)
  expect(wasm(stand)).toEqual(['engine'])
  await page.evaluate(() => window.players[0]!.setSlot('grow', { a: 0, k: 15 }))
  await expect.poll(side).toBe(255)
  expect(wasm(stand)).toEqual(['engine', 'shapes'])
})

test('modules are on their way before the engine is there', async ({ stand }) => {
  await openWith(stand, 'late')
  await stand.add({ src: cut })
  await expect.poll(() => wasm(stand, 'late'), { timeout: 1200 }).toEqual(['engine', 'shapes'])
  expect(await stand.events('ready')).toEqual([])
  await stand.waitFor('ready')
  expect(wasm(stand, 'late')).toEqual(['engine', 'shapes'])
})

test('without the page getting the engine the worker does', async ({ stand }) => {
  await openWith(stand, 'shy')
  await stand.add({ src: cut })
  expect((await stand.waitFor('ready')).warnings).toEqual([])
  expect(wasm(stand, 'shy').filter((name) => name === 'engine').length).toBe(2)
})

test('a page with nothing but compiled animations loads the lean core and no parser', async ({ stand }) => {
  await stand.open({ real: true })
  await stand.add({ src: '/fake/plain.blo#64', autoplay: true, loop: true })
  const { width, warnings } = await stand.waitFor('ready')
  expect([width > 0, warnings]).toEqual([true, []])
  await expect.poll(async () => (await stand.stats()).renders).toBeGreaterThan(3)
  expect(wasm(stand)).toEqual(['binary', 'lean'])
  // It says itself what it needs when its URL does not.
  await stand.add({ src: '/fake/cut.blo' }, { top: 100 })
  await stand.waitFor('ready', 1)
  expect(wasm(stand)).toEqual(['binary', 'lean', 'shapes'])
})

test('compiled and other animations share one engine, whichever comes first', async ({ stand }) => {
  await stand.open({ real: true })
  await stand.add({ src: '/fake/plain.blo#64' })
  await stand.waitFor('ready', 0)
  await stand.add({ src: plain }, { top: 100 })
  await stand.waitFor('ready', 1)
  expect(wasm(stand)).toEqual(['binary', 'lean', 'parse'])
  await stand.open({ real: true })
  stand.requests.length = 0
  await stand.add({ src: plain })
  await stand.waitFor('ready', 0)
  await stand.add({ src: '/fake/plain.blo#64' }, { top: 100 })
  await stand.waitFor('ready', 1)
  expect(wasm(stand)).toEqual(['binary', 'engine'])
})

test('a compiled animation of another version is an error', async ({ stand }) => {
  await stand.open({ real: true })
  await stand.add({ src: '/fake/plain-old.blo#64' })
  expect(await stand.waitFor('error')).toContain('another version')
})
