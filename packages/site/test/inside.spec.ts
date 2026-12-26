/** The drop in the name, for who holds it. */
import { readFileSync } from 'node:fs'
import { expect, test as base, type Page } from '@playwright/test'
import { listen } from '../../player/test/chirp.ts'
import { pads } from '../animations/vessel-score.ts'
import { serve } from '../scripts/serve.ts'

const test = base.extend<{ said: string[] }, { url: string }>({
  url: [async ({}, use) => { const server = await serve(process.env.DIST); await use(server.url); server.close() }, { scope: 'worker' }],
  baseURL: async ({ url }, use) => use(url),
  said: [async ({ page }, use) => {
    const said: string[] = []
    page.on('console', (message) => { 
      // Firefox says that when the machine is slow and a test looks at the frame while it loads.
      // And who opens the inside alone has not touched anything yet.
      if (/error|warning/.test(message.type()) && !/Layout was forced before the page was fully loaded|AudioContext was/.test(message.text())) said.push(message.text())
    })
    page.on('pageerror', (error) => said.push(`${error}`))
    await use(said)
    expect(said).toEqual([])
  }, { auto: true }],
})
test.describe.configure({ timeout: 90_000 })

/** The middle of the drop, once it moves. */
async function drop(page: Page) {
  await page.goto('/')
  const mark = page.locator('.mark')
  await mark.evaluate((it) => new Promise((done) => it.addEventListener('frame', done, { once: true })))
  const { x, y, width } = (await mark.boundingBox())!
  return [x + (239 * width) / 700, y + (262 * width) / 700] as const
}
/** The page in the frame. It writes down where the machines have been, as `vessel: phrase 0`. */
async function visit(page: Page) {
  const frame = (await (await page.waitForSelector('iframe.open', { state: 'attached' })).contentFrame())!
  await frame.evaluate(() => {
    const seen: string[] = ((window as any).seen = [])
    document.querySelectorAll('bloddie-player').forEach((it) => it.addEventListener('stateMachineStateEntered', (event) => seen.push(`${it.getAttribute('state-machine')}: ${(event as CustomEvent).detail.state}`)))
  })
  const been = (state: string, timeout = 25_000) => expect.poll(() => frame.evaluate(() => (window as any).seen as string[]), { timeout }).toContain(state)
  return { frame, been, level: () => frame.evaluate(() => window.heard().level) }
}
const four = ['red', 'white', 'germ', 'drop'] as const

test('holding the drop leads inside, where everybody can be poked and heard, and out again', async ({ page }) => {
  await page.addInitScript(listen)
  const loaded: string[] = []
  page.on('request', (request) => loaded.push(request.url()))
  const at = await drop(page)
  expect(loaded.filter((url) => /inside|egg|engine|\.lottie/.test(url))).toEqual([])
  await page.mouse.move(...at)
  await page.mouse.down()
  const { frame, been, level } = await visit(page)
  await been('inside: burst')
  await page.mouse.up()
  await been('inside: still')
  // All in one moment, and each one answers by itself.
  for (const who of four) {
    const { x, y, width } = (await frame.locator(`[state-machine=${who}]`).boundingBox())!
    await page.mouse.click(x + width / 2, y + width * 0.55)
  }
  for (const who of four) await been(`${who}: play`)
  await been('vessel: phrase 0')
  await expect.poll(level).toBeGreaterThan(0.02)
  await frame.locator('#mute').click()
  await expect.poll(level).toBe(0)
  await page.keyboard.press('Escape')
  // It takes two seconds, and more where the processor has to draw all of the window.
  await expect(page.locator('iframe')).toHaveCount(0, { timeout: 20_000 })
  await expect(page.locator('[inert]')).toHaveCount(0)
  await expect(page.locator('.egg')).toContainText('You have been inside')
})

test('the drop leaves from where it is in the name, however fast it arrives', async ({ page, browserName }) => {
  test.skip(browserName === 'firefox', 'It freezes for ten seconds when a canvas is copied while a worker draws to it.')
  const at = await drop(page)
  for (const late of [0, 300]) {
    if (late) await page.route(/inside|engine|machine/, async (route) => { await new Promise((done) => setTimeout(done, late)); await route.continue() })
    // As soon as its frame can be seen, and before it moves: the middle of what is red there.
    const first = page.evaluate(() => new Promise<[number, number]>((done) => new MutationObserver((_, it) => {
      const opened = document.querySelector<HTMLIFrameElement>('iframe.open')
      if (!opened) return
      it.disconnect()
      const door = opened.contentDocument!.querySelector('#door')!, from = (door.shadowRoot ?? door).querySelector('canvas')!, { width, height } = from, to = new OffscreenCanvas(width, height).getContext('2d')!
      to.drawImage(from, 0, 0)
      const { data } = to.getImageData(0, 0, width, height), ratio = innerWidth / width
      let left = Infinity, right = 0, bottom = 0
      for (let i = 0; i < data.length; i += 4) if (data[i + 3]! > 200 && data[i]! > 200 && data[i + 1]! < 80) { const x = (i / 4) % width; left = Math.min(left, x); right = Math.max(right, x); bottom = Math.max(bottom, Math.floor(i / 4 / width)) }
      done([((left + right) / 2) * ratio, (bottom - (right - left) / 2) * ratio])
    }).observe(document.body, { subtree: true, childList: true, attributeFilter: ['class'] })))
    await page.mouse.move(...at)
    await page.mouse.down()
    const [x, y] = await first
    expect(Math.hypot(x - at[0], y - at[1])).toBeLessThan(8)
    await page.mouse.up()
    await expect(page.locator('iframe')).toHaveCount(0, { timeout: 20_000 })
  }
})

test('letting go early changes nothing', async ({ page }) => {
  const at = await drop(page)
  await page.mouse.move(...at)
  await page.mouse.down()
  await visit(page)
  // There is only one drop.
  await expect(page.locator('.mark')).toHaveClass(/away/)
  await page.waitForTimeout(900)
  await page.mouse.up()
  await expect(page.locator('iframe')).toHaveCount(0)
  await expect(page.locator('.mark')).not.toHaveClass(/away/)
  await expect(page.locator('html')).not.toHaveClass(/holding/)
  await expect(page.locator('.egg')).toContainText('Do not hold the drop')
})

test('it works with the keyboard alone', async ({ page }) => {
  await drop(page)
  await page.locator('#rhesus').evaluate((it) => { it.scrollIntoView({ behavior: 'instant' }); it.focus({ preventScroll: true }) })
  const top = await page.evaluate(() => scrollY)
  await page.keyboard.down('b')
  const { frame, been } = await visit(page)
  await been('inside: still')
  await page.keyboard.up('b')
  await expect(frame.locator('#out')).toBeFocused()
  await frame.getByRole('button', { name: 'the drum' }).focus()
  await page.keyboard.press('Enter')
  await been('red: play')
  await expect(frame.locator('#said')).toHaveText('A drum with feelings.')
  // And from anywhere.
  await page.keyboard.press('3')
  await been('germ: play')
  await page.keyboard.press('Escape')
  await expect(page.locator('iframe')).toHaveCount(0, { timeout: 20_000 })
  await expect(page.locator('#rhesus')).toBeFocused()
  // Firefox rounds.
  expect(Math.abs((await page.evaluate(() => scrollY)) - top)).toBeLessThanOrEqual(1)
})

test('a click, a drag and who wants less motion do not open it', async ({ page, browser, url }) => {
  const [x, y] = await drop(page)
  await page.mouse.click(x, y)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 90, y + 90)
  await page.waitForTimeout(600)
  await page.mouse.up()
  await expect(page.locator('iframe')).toHaveCount(0)
  const calm = await (await browser.newContext({ reducedMotion: 'reduce' })).newPage()
  await calm.goto(url)
  await expect(calm.locator('.egg')).toBeHidden()
  await calm.keyboard.down('b')
  await calm.waitForTimeout(900)
  await expect(calm.locator('iframe')).toHaveCount(0)
  await calm.context().close()
})

/** How many bytes a sound of an animation has, by which the page can be asked for it. */
const bytesOf = (file: string, sound: string) => { const zip = readFileSync(new URL(`../src/anim/${file}.lottie`, import.meta.url)); return zip.readUInt32LE(zip.lastIndexOf(`u/${sound}.mp3`) - 22) }

test('what somebody taps comes back in every loop and in time, awake, on the way to sleep, asleep and in the morning', async ({ page }) => {
  test.setTimeout(200_000)
  // What the hardware is told to play, and when.
  await page.addInitScript(() => {
    const files = new WeakMap<AudioBuffer, number>(), given: { file: number; from: number; at: number; until: number }[] = ((window as any).given = [])
    const { decodeAudioData } = BaseAudioContext.prototype, { start, stop } = AudioBufferSourceNode.prototype, notes = new WeakMap<AudioBufferSourceNode, (typeof given)[0]>()
    BaseAudioContext.prototype.decodeAudioData = function (data: ArrayBuffer) { const { byteLength } = data; return decodeAudioData.call(this, data).then((buffer) => (files.set(buffer, byteLength), buffer)) }
    AudioBufferSourceNode.prototype.start = function (at = 0, from = 0) { const note = { file: files.get(this.buffer!)!, from, at, until: Infinity }; notes.set(this, note); given.push(note); return start.call(this, at, from) }
    AudioBufferSourceNode.prototype.stop = function (at = 0) { const note = notes.get(this); if (note) note.until = at || this.context.currentTime; return stop.call(this, at) }
  })
  await page.goto('/inside')
  await page.waitForFunction(() => [...document.querySelectorAll('bloddie-player')].every((it) => it.player?.info))
  await page.evaluate(() => {
    const seen: string[] = ((window as any).seen = [])
    document.querySelector('#vessel')!.addEventListener('stateMachineStateEntered', (event) => seen.push((event as CustomEvent).detail.state))
  })
  const been = (state: string) => page.waitForFunction((state) => ((window as any).seen as string[]).includes(state), state, { timeout: 60_000 })
  await page.keyboard.down('b')
  await been('fall')
  await page.keyboard.up('b')
  await been('phrase 0')
  await page.waitForTimeout(200)
  // Nobody taps exactly in time. The first beats of the loop are those in which the song slows down later.
  for (const [key, wait] of [['1', 270], ['3', 350], ['2', 410], ['4', 0]] as const) { await page.keyboard.press(key); await page.waitForTimeout(wait) }
  // They would not sleep after a phrase in which somebody has tapped, and only after two.
  await page.evaluate(() => { const { player } = document.querySelector('#vessel') as HTMLElementTagNameMap['bloddie-player']; player!.stateMachineSetInput('before', 1e6); player!.stateMachineSetInput('quiet', 1) })
  await been('night 0')
  await page.waitForTimeout(10_000)
  for (let i = 0; i < 8; i++) { await page.keyboard.press('4'); await page.waitForTimeout(300) }
  await been('morning')
  await page.waitForTimeout(6000)

  const given = (await page.evaluate(() => (window as any).given as { file: number; from: number; at: number; until: number }[])).filter(({ at, until, from }) => until > at + 0.002 && from < 0.04)
  const times = (file: string, sound: string) => { const bytes = bytesOf(file, sound); return given.filter((it) => it.file === bytes).map((it) => it.at).sort((a, b) => a - b) }
  // The bass plays all eighths of the day, and the music box every beat of the night.
  const bass = times('vessel', 'bass'), box = times('vessel', 'box'), dusk = box[0]!, dawn = box.at(-1)! + 1
  const parts = (list: number[], count: number, most: number) => list.flatMap((at, i) => (list[i + 1]! - at < most ? Array.from({ length: count }, (_, k) => at + ((list[i + 1]! - at) * k) / count) : [at]))
  const grid = [...parts(bass, 2, 2), ...parts(box, 4, 1.3)]
  const stops = bass.filter((at) => at < dusk).at(-1)!, slow = dusk - 3.6
  const off: Record<string, number[]> = { day: [], falling: [], night: [], morning: [] }
  for (const who of ['red', 'white', 'germ'] as const) {
    // The bass begins when the loop comes around for the first time, so what is before that was by hand.
    const all = times(who, pads[who].sample).filter((at) => at > bass[0]! - 0.05)
    // The day has twenty seconds and its loop five, the night ten and more and its loop nine.
    const day = all.filter((at) => at < slow), night = all.filter((at) => at > dusk - 0.1 && at < dawn), morning = all.filter((at) => at > dawn + 0.3)
    expect(day.length).toBeGreaterThanOrEqual(2)
    expect(night.length).toBeGreaterThanOrEqual(1)
    expect(morning.length).toBeGreaterThanOrEqual(1)
    for (const at of all) {
      // Where there is something to compare with.
      if (at < bass[0]! || at > bass.at(-1)! || (at > stops && at < dusk) || (at > dawn - 1 && at < dawn + 0.3)) continue
      off[at < slow ? 'day' : at < dusk ? 'falling' : at < dawn ? 'night' : 'morning']!.push(Math.min(...grid.map((it) => Math.abs(it - at))))
    }
  }
  // A test shares its machine with others, which holds up the song now and then. So this asks for what is usual, and that each part has its own time.
  const middle = Object.values(off).flat().sort((a, b) => a - b)
  expect(middle[middle.length >> 1], JSON.stringify(off)).toBeLessThan(0.04)
  for (const [when, list] of Object.entries(off)) expect(Math.min(...list), `${when}: ${list}`).toBeLessThan(0.08)
})
