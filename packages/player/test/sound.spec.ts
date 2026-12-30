import { chirp, embedded, listen, sounding, zip } from './chirp.ts'
import { apart, asked, level, loud, play, silent, together } from './ear.ts'
import { expect, test } from './helpers.ts'

test.beforeEach(({ page }) => page.addInitScript(listen))

test('a file with sound is silent, and loads nothing for it, until the page wants to hear it', async ({ stand, page, browserName }) => {
  await play(stand, sounding(), { sound: undefined })
  await page.waitForTimeout(300)
  expect(asked(stand)).toEqual([])
  expect(await level(page)).toBe(0)
  await page.evaluate(() => window.players[0]!.set({ sound: true }))
  await loud(page)
  await together(page)
  // What a worker imports in Firefox goes unnoticed here.
  if (browserName !== 'firefox') expect(asked(stand).sort()).toEqual(['/dist/score.js', '/dist/sound.js', '/dist/sound.wasm'])
  await page.evaluate(() => window.players[0]!.set({ sound: false }))
  await silent(page)
})

test('one click unlocks sound while the script is still downloading', async ({ stand, page }) => {
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  await page.route('**/dist/sound.js', async route => {
    await held
    await route.continue()
  })
  const loading = page.waitForRequest('**/dist/sound.js')
  await play(stand, sounding(), { loop: true })
  await loading
  await page.evaluate(() => {
    const resume = AudioContext.prototype.resume
    AudioContext.prototype.resume = function () {
      document.title = 'resumed'
      return resume.call(this)
    }
  })
  await page.mouse.click(10, 10)
  expect(await page.title()).toBe('resumed')
  release()
  await loud(page)
})

test('a page that says false gets ready without the files', async ({ stand, page }) => {
  await play(stand, sounding(), { sound: false })
  await expect.poll(() => asked(stand)).toEqual(['/dist/sound.js'])
  await page.waitForTimeout(200)
  expect(asked(stand)).toEqual(['/dist/sound.js'])
  expect(await level(page)).toBe(0)
})

test('the sound follows pauses, jumps, speed and loops', async ({ stand, page }) => {
  await play(stand, sounding(), { loop: true })
  await loud(page)
  await together(page)
  await page.evaluate(() => window.players[0]!.pause())
  await silent(page)
  await page.evaluate(() => window.players[0]!.seek(150))
  await page.waitForTimeout(150)
  expect(await level(page)).toBe(0)
  await page.evaluate(() => window.players[0]!.play())
  await loud(page)
  await together(page)
  await page.evaluate(() => window.players[0]!.seek(30))
  await together(page)
  await page.evaluate(() => window.players[0]!.setSpeed(1.5))
  await together(page, 1.5)
  await page.evaluate(() => (window.players[0]!.setSpeed(1), window.players[0]!.seek(225)))
  await page.waitForTimeout(400)
  await loud(page)
  await together(page)
})

test('it is silent backwards, out of view and after the player is gone', async ({ stand, page }) => {
  await play(stand, sounding(), { loop: true })
  await loud(page)
  await page.evaluate(() => window.players[0]!.set({ direction: -1 }))
  await silent(page)
  await page.evaluate(() => window.players[0]!.set({ direction: 1 }))
  await loud(page)
  for (const offscreen of ['pause', 'continue', 'render'] as const) {
    await page.evaluate((offscreen) => {
      window.players[0]!.set({ offscreen })
      window.players[0]!.canvas.style.top = '5000px'
    }, offscreen)
    await silent(page)
    await page.evaluate(() => (window.players[0]!.canvas.style.top = '0'))
    await loud(page)
    await together(page)
  }
  await page.evaluate(() => window.players[0]!.destroy())
  await silent(page)
})

test('it is silent in a hidden tab, even where the clock goes on', async ({ stand, page }) => {
  await play(stand, sounding(), { loop: true, hiddenTab: 'continue' })
  await loud(page)
  const hide = (hidden: boolean) =>
    page.evaluate((hidden) => {
      Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)
  await hide(true)
  await silent(page)
  await hide(false)
  await loud(page)
  await together(page)
})

test('the volume can change, and two players do not get in the way of each other', async ({ stand, page }) => {
  await play(stand, sounding(), { loop: true, volume: 0.5 })
  await loud(page, 0.25)
  await page.evaluate(() => window.players[0]!.set({ volume: 1 }))
  await loud(page, 0.5)
  await stand.add({ src: sounding(), autoplay: true, sound: true, volume: 0 }, { top: 100 })
  await stand.waitFor('ready', 1)
  await page.waitForTimeout(200)
  await page.evaluate(() => window.players[1]!.destroy())
  await loud(page, 0.5)
  await together(page)
})

test('layers sound between their ends, at their level', async ({ stand, page }) => {
  await play(stand, sounding(embedded, { ip: 60, op: 120, st: 30, au: { lv: { a: 0, k: [50, 50] } } }), { autoplay: false })
  const at = (frame: number) => page.evaluate((frame) => (window.players[0]!.seek(frame), window.players[0]!.play()), frame)
  await at(0)
  await page.waitForTimeout(400)
  expect(await level(page)).toBe(0)
  await at(65)
  await loud(page, 0.25)
  const off = await apart(page)
  expect(Math.abs(off + 0.5)).toBeLessThan(0.13)
  await at(130)
  await silent(page)
})

test('sounds next to the file and in an archive are found, and what is broken is left out', async ({ stand, page }) => {
  const warnings: string[] = []
  page.on('console', (message) => message.type() === 'warning' && warnings.push(message.text()))
  await page.context().route('**/far/**', (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('.json')) return route.fulfill({ body: JSON.stringify(sounding('chirp.wav')).replace('"u":""', '"u":"loud\\/"') })
    if (path === '/far/loud/chirp.wav') return route.fulfill({ body: chirp() })
    return route.fulfill({ status: 404 })
  })
  await stand.open({ real: true })
  const archive = zip({
    'manifest.json': JSON.stringify({ version: '2', animations: [{ id: 'x' }] }),
    'a/x.json': JSON.stringify({ ...sounding('chirp.wav'), assets: [{ id: 'a', u: '/u/', p: 'chirp.wav' }] }),
    'u/chirp.wav': chirp(),
  })
  const add = async (what: { url: string } | { bytes: string }) => {
    await page.evaluate(() => window.players.splice(0).forEach((it) => it.destroy()))
    await silent(page)
    await page.evaluate((what) => {
      document.body.replaceChildren(Object.assign(document.createElement('canvas'), { style: 'width:100px;height:100px' }))
      const src = 'url' in what ? what.url : Uint8Array.from(atob(what.bytes), (it) => it.charCodeAt(0))
      window.players.push(new window.bloddie.Player(document.querySelector('canvas')!, { src, autoplay: true, sound: true, loop: true }))
    }, what)
  }
  await add({ url: '/far/away.json' })
  await loud(page)
  await add({ bytes: archive.toString('base64') })
  await loud(page)
  expect(warnings).toEqual([])
  const broken = [sounding('gone.wav'), sounding('data:audio/wav;base64,AAAA')]
  for (const [i, file] of broken.entries()) {
    await add({ bytes: Buffer.from(JSON.stringify(file)).toString('base64') })
    await expect.poll(() => warnings.length).toBe(i + 1)
    expect(warnings[i]).toMatch(/Sound was skipped/)
    expect(await level(page)).toBe(0)
  }
})

test('of a loop there and back only the way there is heard', async ({ stand, page }) => {
  await play(stand, sounding(), { bounce: true, loop: true, segment: [60, 120] })
  for (let i = 0; i < 2; i++) {
    await loud(page)
    await together(page)
    await silent(page)
  }
})

test('a real file, with MP3 in precomps, is heard', async ({ stand, page }) => {
  const warnings: string[] = []
  page.on('console', (message) => message.type() === 'warning' && warnings.push(message.text()))
  await stand.open({ real: true })
  await stand.add({ src: '/corpus/suites/LottieFiles-dotlottie-rs-happy_birthday_audio.json', autoplay: true, sound: true, loop: true })
  await stand.waitFor('ready')
  await expect.poll(() => page.evaluate(() => window.heard().level), { timeout: 12_000 }).toBeGreaterThan(0.02)
  expect(warnings).toEqual([])
})
