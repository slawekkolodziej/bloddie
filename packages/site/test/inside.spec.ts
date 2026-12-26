/** The drop in the name, for who holds it. */
import { readFileSync } from 'node:fs'
import { expect, test as base, type Page } from '@playwright/test'
import { listen } from '../../player/test/chirp.ts'
import { slowedAt, TEMPO } from '../animations/inside-times.ts'
import { AGAIN, GONE, HIGH, HIGHEST, HIT, HOLD, IDLE, JUMP } from '../animations/mark-times.ts'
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
  return [x + (239 * width) / 700, y + (340 * width) / 700] as const
}
/** Writes down which frames of the name have been seen, one after the other. */
async function watch(page: Page) {
  const mark = page.locator('.mark')
  await mark.evaluate((it) => { const all: number[] = ((window as any).frames_ = []); it.addEventListener('frame', (event) => all.push((event as CustomEvent<number>).detail)) })
  return {
    /** In this part of the file, how many. */
    seen: ([from, to]: readonly [number, number]) => page.evaluate(([from, to]) => ((window as any).frames_ as number[]).filter((it) => it >= from! && it < to!).length, [from, to]),
    forget: () => page.evaluate(() => void ((window as any).frames_.length = 0)),
  }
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
  // That is the moment in which it bursts.
  const { frame, been, level } = await visit(page)
  await page.mouse.up()
  await been('inside: still')
  // Keys work at once, and yet nobody sees a line around a button without having used Tab.
  expect(await frame.evaluate(() => [document.activeElement!.id, document.querySelectorAll('button:focus-visible').length])).toEqual(['title', 0])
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

test('nobody vanishes when tapped, not even for one frame', async ({ page, browserName }) => {
  test.skip(browserName === 'firefox', 'It freezes for ten seconds when a canvas is copied while a worker draws to it.')
  const at = await drop(page)
  await page.mouse.move(...at)
  await page.mouse.down()
  const { frame, been } = await visit(page)
  await page.mouse.up()
  await been('vessel: phrase 0')
  // How much of each canvas is painted, in every frame.
  await frame.evaluate((four) => {
    const least: Record<string, number> = ((window as any).least = {})
    for (const who of four) {
      const it = document.querySelector(`[state-machine=${who}]`)!, canvas = (it.shadowRoot ?? it).querySelector('canvas')!, small = new OffscreenCanvas(32, 32).getContext('2d', { willReadFrequently: true })!
      const look = () => {
        small.clearRect(0, 0, 32, 32)
        small.drawImage(canvas, 0, 0, 32, 32)
        least[who] = Math.min(least[who] ?? Infinity, small.getImageData(0, 0, 32, 32).data.filter((alpha, i) => i % 4 === 3 && alpha > 100).length)
        requestAnimationFrame(look)
      }
      look()
    }
  }, four)
  for (let i = 0; i < 3; i++) for (const who of four) {
    const { x, y, width } = (await frame.locator(`[state-machine=${who}]`).boundingBox())!
    await page.mouse.click(x + width / 2, y + width * 0.55)
    await page.waitForTimeout(200)
  }
  const least = await frame.evaluate(() => (window as any).least as Record<string, number>)
  for (const who of four) expect(least[who], who).toBeGreaterThan(60)
})

test('the drop bursts where it is in the name, however late the rest is there, and lands there', async ({ page, browserName }) => {
  test.skip(browserName === 'firefox', 'It freezes for ten seconds when a canvas is copied while a worker draws to it.')
  const at = await drop(page), one = (await page.locator('.mark').boundingBox())!.width / 700
  const { seen, forget } = await watch(page)
  for (const late of [0, 1600]) {
    if (late) await page.route(/inside|engine|machine/, async (route) => { await new Promise((done) => setTimeout(done, late)); await route.continue() })
    // As soon as its frame can be seen: what is red there.
    const first = page.evaluate(() => new Promise<[left: number, right: number, bottom: number]>((done) => new MutationObserver((_, it) => {
      const opened = document.querySelector<HTMLIFrameElement>('iframe.open')
      if (!opened) return
      it.disconnect()
      const door = opened.contentDocument!.querySelector('#door')!, from = (door.shadowRoot ?? door).querySelector('canvas')!, { width, height } = from, to = new OffscreenCanvas(width, height).getContext('2d')!
      to.drawImage(from, 0, 0)
      const { data } = to.getImageData(0, 0, width, height), ratio = innerWidth / width
      let left = Infinity, right = 0, bottom = 0
      for (let i = 0; i < data.length; i += 4) if (data[i + 3]! > 200 && data[i]! > 200 && data[i + 1]! < 80) { const x = (i / 4) % width; left = Math.min(left, x); right = Math.max(right, x); bottom = Math.max(bottom, Math.floor(i / 4 / width)) }
      done([left * ratio, right * ratio, bottom * ratio])
    }).observe(document.body, { subtree: true, childList: true, attributeFilter: ['class'] })))
    await page.mouse.move(...at)
    await page.mouse.down()
    const [left, right, bottom] = await first
    // As wide as it has become there, and on its feet.
    expect(Math.abs((left + right) / 2 - at[0])).toBeLessThan(8)
    expect(Math.abs(bottom - at[1] - 50 * one)).toBeLessThan(6)
    expect((right - left) / one).toBeGreaterThan(100)
    // Who has to wait sees it sweat for longer.
    if (late) expect(await seen(AGAIN)).toBeGreaterThan(20)
    await page.mouse.up()
    const { been } = await visit(page)
    await been('inside: still')
    // The name has a gap then.
    await expect.poll(() => seen(GONE)).toBeGreaterThan(5)
    await forget()
    await page.keyboard.press('Escape')
    await expect(page.locator('iframe')).toHaveCount(0, { timeout: 20_000 })
    expect(await seen([HIT, IDLE[1]])).toBeGreaterThan(5)
    expect(await seen([IDLE[0], HIT])).toBe(0)
    await forget()
  }
})

test('a push makes it jump, and the higher the longer it was held', async ({ page }) => {
  const loaded: string[] = []
  page.on('request', (request) => loaded.push(request.url()))
  const at = await drop(page), { seen, forget } = await watch(page)
  await page.mouse.move(...at)
  const all = [[JUMP, HIT], HIGH, HIGHEST] as const
  for (const [i, long] of [0, 1500, 2700].entries()) {
    await forget()
    await page.mouse.down()
    if (long) await expect.poll(() => seen(HOLD)).toBeGreaterThan(3)
    await page.waitForTimeout(long)
    await page.mouse.up()
    // Up, and down again, and then it is as before.
    await expect.poll(() => seen(all[i]!), { timeout: 10_000 }).toBeGreaterThan(5)
    await expect.poll(() => seen([HIT + 10, IDLE[1]]), { timeout: 10_000 }).toBeGreaterThan(20)
    for (const other of all) if (other !== all[i]) expect(await seen(other)).toBe(0)
    if (!long) expect(loaded.filter((url) => /inside|egg|engine|\.lottie/.test(url))).toEqual([])
  }
  await expect(page.locator('iframe')).toHaveCount(0)
  await expect(page.locator('html')).not.toHaveClass(/holding/)
  await expect(page.locator('.egg')).toContainText('Do not hold the drop')
  // Its picture goes on above the letters, but what is there can still be clicked.
  expect(await page.locator('nav a').evaluateAll((all) => all.every((it) => { const { x, y, width, height } = it.getBoundingClientRect(); return document.elementFromPoint(x + width / 2, y + height / 2) === it }))).toBe(true)
})

/** Writes down the tones that the drop in the name makes: when, how high they end up, and when they stop. A phone only lets a context run once a finger has gone up. */
const tones = (page: Page, phone = false) => page.addInitScript((phone) => {
  const all: { asked: number; at: number; hz: number[]; until: number }[] = [], contexts: AudioContext[] = [], notes = new WeakMap<OscillatorNode, (typeof all)[0]>()
  if (top === window) Object.assign(window, { tones: all, contexts, lifted: -Infinity })
  const outer = top as unknown as { lifted: number; contexts: AudioContext[] }, open = new WeakSet<AudioContext>(), may = (it: AudioContext) => !phone || open.has(it) || (performance.timeOrigin + performance.now() - outer.lifted < 5000 && !!open.add(it))
  for (const type of ['pointerup', 'click']) addEventListener(type, () => (outer.lifted = performance.timeOrigin + performance.now()), true)
  const { resume } = AudioContext.prototype, { start, stop } = OscillatorNode.prototype
  AudioContext.prototype.resume = function () { return may(this) ? resume.call(this) : new Promise(() => {}) }
  window.AudioContext = class extends AudioContext { constructor() { super(); outer.contexts.push(this); if (!may(this)) this.suspend() } }
  OscillatorNode.prototype.start = function (at = 0) { const note = { asked: performance.now(), at: (at || this.context.currentTime) - this.context.currentTime, hz: [] as number[], until: Infinity }; notes.set(this, note); if (this.type === 'triangle') all.push(note); return start.call(this, at) }
  OscillatorNode.prototype.stop = function (at = 0) { const note = notes.get(this); if (note) note.until = at - this.context.currentTime; return stop.call(this, at) }
  const { exponentialRampToValueAtTime } = AudioParam.prototype
  AudioParam.prototype.exponentialRampToValueAtTime = function (value, at) { if (value > 20) (window as any).last = value; return exponentialRampToValueAtTime.call(this, value, at) }
  const { connect } = AudioNode.prototype
  AudioNode.prototype.connect = function (this: AudioNode, ...args: any[]) { if (this instanceof OscillatorNode && this.type === 'triangle') { const hz = (window as any).last; queueMicrotask(() => notes.get(this)?.hz.push(hz)) } return (connect as any).apply(this, args) } as any
}, phone)
const sounded = (page: Page) => page.evaluate(() => ((window as any).tones as { asked: number; at: number; hz: number[]; until: number }[]).map(({ asked, at, hz, until }) => ({ asked, at, hz: hz[0]!, until })))
const contexts = (page: Page) => page.evaluate(() => ((window as any).contexts as AudioContext[]).map(({ state }) => state))
/** What a finger does. Browsers only let a pointer be captured that is there. */
const finger = async (page: Page, [clientX, clientY]: readonly [number, number]) => {
  await page.evaluate(() => { Element.prototype.setPointerCapture = () => {} })
  return (type: string) => page.evaluate(([type, clientX, clientY]) => { const now = performance.now(); document.querySelector('.mark')!.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: 1, isPrimary: true, bubbles: true, clientX, clientY })); return now }, [type, clientX, clientY] as const)
}

test('it squeaks when it is pushed, and bounces the higher the longer that was, and then no hardware runs', async ({ page }) => {
  await tones(page)
  const at = await drop(page), { seen, forget } = await watch(page)
  // What it does by itself is silent.
  await expect.poll(() => seen([JUMP, HIT]), { timeout: 15_000 }).toBeGreaterThan(5)
  await expect.poll(() => seen([HIT + 10, IDLE[1]]), { timeout: 10_000 }).toBeGreaterThan(20)
  expect(await contexts(page)).toEqual([])
  await page.mouse.move(...at)
  for (const [long, hz] of [[40, 330], [1400, 392], [2600, 494]] as const) {
    await forget()
    const before = (await sounded(page)).length, down = await page.evaluate(() => performance.now())
    await page.mouse.down()
    await page.waitForTimeout(long)
    const up = await page.evaluate(() => performance.now())
    await page.mouse.up()
    await expect.poll(async () => (await sounded(page)).length).toBe(before + 2)
    const [squeak, boing] = (await sounded(page)).slice(before)
    expect(squeak!.hz).toBe(523)
    expect(squeak!.asked - down).toBeLessThan(250)
    expect(boing!.hz).toBe(hz)
    expect(boing!.asked - up).toBeLessThan(250)
    expect(boing!.at).toBeLessThan(0.2)
    await expect.poll(() => contexts(page), { timeout: 5000 }).toEqual(['suspended'])
    await expect(page.locator('iframe')).toHaveCount(0)
    await expect.poll(() => seen([HIT + 10, IDLE[1]]), { timeout: 10_000 }).toBeGreaterThan(20)
  }
})

test('on a phone the first tap unlocks all sound, and a finger that scrolls makes none', async ({ page }) => {
  await page.addInitScript(listen)
  await tones(page, true)
  const at = await drop(page), touch = await finger(page, at)
  await touch('pointerdown')
  await page.waitForTimeout(60)
  // Nothing it could play with yet.
  expect(await contexts(page)).toEqual([])
  await touch('pointerup')
  await expect.poll(async () => (await sounded(page)).map(({ hz }) => hz)).toEqual([330])
  await expect.poll(() => contexts(page), { timeout: 5000 }).toEqual(['suspended'])
  // Now it also sounds when the finger comes down, but only once it may have moved.
  await touch('pointerdown')
  await expect.poll(async () => (await sounded(page)).map(({ hz }) => hz)).toEqual([330, 523])
  expect((await sounded(page))[1]!.at).toBeCloseTo(0.08, 2)
  await touch('pointercancel')
  const [, squeak] = await sounded(page)
  expect(squeak!.until).toBeLessThan(0.1)
  await expect.poll(() => contexts(page), { timeout: 5000 }).toEqual(['suspended'])
  expect((await sounded(page)).length).toBe(2)
  // And who holds it now hears all of the inside with the finger still down.
  await touch('pointerdown')
  const { been, level } = await visit(page)
  await been('vessel: phrase 0')
  expect(await contexts(page)).toEqual(['running'])
  await expect.poll(level).toBeGreaterThan(0.01)
  await touch('pointerup')
})

test('held on a phone before any tap, it gets away and opens nothing, and after a tap it leads inside', async ({ page }) => {
  await page.addInitScript(listen)
  await tones(page, true)
  const loaded: string[] = []
  page.on('request', (request) => loaded.push(request.url()))
  const at = await drop(page), touch = await finger(page, at), { seen, forget } = await watch(page)
  // As often as one likes, and with the finger still down.
  for (let i = 0; i < 2; i++) {
    await forget()
    await touch('pointerdown')
    await expect.poll(() => seen(HIGHEST), { timeout: 15_000 }).toBeGreaterThan(5)
    await expect.poll(() => seen([HIT + 10, IDLE[1]]), { timeout: 10_000 }).toBeGreaterThan(20)
    // Lifted after so long, a finger does not count for all phones.
    await touch('pointercancel')
  }
  expect(await contexts(page)).toEqual([])
  expect(loaded.filter((url) => /inside|egg|engine|\.lottie/.test(url))).toEqual([])
  await touch('pointerdown')
  await page.waitForTimeout(60)
  await touch('pointerup')
  // It may still have to come down, and squeaks after that.
  await expect.poll(async () => (await sounded(page)).map(({ hz }) => hz)).toContain(330)
  await touch('pointerdown')
  const { been, level } = await visit(page)
  await been('vessel: phrase 0')
  await expect.poll(level).toBeGreaterThan(0.01)
  await touch('pointerup')
  expect(await page.locator('iframe').count()).toBe(1)
})

test('where there is no sound at all, a tap is enough', async ({ page }) => {
  await page.addInitScript(() => { AudioContext.prototype.resume = () => new Promise(() => {}) })
  await page.mouse.click(...(await drop(page)))
  await page.mouse.down()
  await visit(page)
  await page.mouse.up()
})

test('muted inside, the drop in the name is silent as well, and stays so', async ({ page }) => {
  await tones(page)
  const at = await drop(page)
  await page.mouse.move(...at)
  for (const again of [false, true]) {
    const before = (await sounded(page)).length
    await page.mouse.down()
    const { frame, been } = await visit(page)
    await page.mouse.up()
    await been('inside: still')
    await expect(frame.locator('#mute')).toHaveAttribute('aria-pressed', `${again}`)
    await expect(frame.locator('#mute .slash').last()).toBeVisible({ visible: again })
    if (!again) await frame.locator('#mute').click()
    else expect((await sounded(page)).length).toBe(before)
    await page.keyboard.press('Escape')
    await expect(page.locator('iframe')).toHaveCount(0, { timeout: 20_000 })
    await expect.poll(() => contexts(page), { timeout: 5000 }).toEqual(['suspended'])
    await page.mouse.move(...at)
  }
})

test('pushed while it is in the air, it comes down first', async ({ page }) => {
  const at = await drop(page), { seen, forget } = await watch(page)
  await page.mouse.click(...at)
  await expect.poll(() => seen([JUMP, HIT])).toBeGreaterThan(3)
  await forget()
  await page.mouse.move(...at)
  await page.mouse.down()
  await expect.poll(() => seen([HOLD[0] + 20, HOLD[1]])).toBeGreaterThan(3)
  await page.mouse.up()
  await expect.poll(() => seen([JUMP, HIT])).toBeGreaterThan(3)
})

test('a finger that scrolls does not make it jump, and opens nothing', async ({ page }) => {
  const [clientX, clientY] = await drop(page), { seen, forget } = await watch(page), finger = { pointerType: 'touch', pointerId: 1, isPrimary: true, bubbles: true, clientX, clientY }
  // Browsers only let a pointer be captured that is there.
  await page.evaluate(() => { Element.prototype.setPointerCapture = () => {} })
  await forget()
  await page.locator('.mark').dispatchEvent('pointerdown', finger)
  await page.waitForTimeout(120)
  await page.locator('.mark').dispatchEvent('pointercancel', finger)
  await expect.poll(() => seen([IDLE[0], 60])).toBeGreaterThan(10)
  expect(await seen([JUMP, HIT])).toBe(0)
  await page.waitForTimeout(500)
  await expect(page.locator('iframe')).toHaveCount(0)
})

test('it works with the keyboard alone', async ({ page }) => {
  await drop(page)
  await page.locator('#rhesus').evaluate((it) => { it.scrollIntoView({ behavior: 'instant' }); it.focus({ preventScroll: true }) })
  await page.keyboard.down('b')
  const { frame, been } = await visit(page)
  await been('inside: still')
  await page.keyboard.up('b')
  await expect(frame.locator('#title')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(frame.locator('#mute')).toBeFocused()
  await expect(frame.locator('#mute')).toHaveCSS('outline-style', 'solid')
  await frame.getByRole('button', { name: 'the drum' }).focus()
  await page.keyboard.press('Enter')
  await been('red: play')
  await expect(frame.locator('#said')).toHaveText('Boom.')
  // Nobody has to read it twice.
  await expect(frame.locator('#said')).toHaveCSS('opacity', '1')
  await expect(frame.locator('#said')).toHaveCSS('opacity', '0', { timeout: 10_000 })
  // And from anywhere.
  await page.keyboard.press('3')
  await been('germ: play')
  await page.keyboard.press('Escape')
  await expect(page.locator('iframe')).toHaveCount(0, { timeout: 20_000 })
  await expect(page.locator('#rhesus')).toBeFocused()
  // One was brought to where it happens, and stays there.
  await expect(page.locator('.mark')).toBeInViewport({ ratio: 0.7 })
})

test('the buttons can be read under the pointer', async ({ page }) => {
  await page.goto('/inside.html')
  await page.addStyleTag({ content: '#top, #tap, #clear { visibility: visible !important; opacity: 1 !important; display: flex !important }' })
  for (const button of await page.locator('#top button, #tap button').all()) {
    await button.hover({ force: true })
    const [color, behind] = await button.evaluate((it) => { const { color, backgroundColor } = getComputedStyle(it); return [color, backgroundColor] })
    expect(color, (await button.textContent())!).not.toBe(behind)
  }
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
  await page.waitForFunction(() => ((window as any).seen as string[]).some((state) => state.startsWith('morning')), null, { timeout: 60_000 })
  await page.waitForTimeout(7000)

  const told = await page.evaluate(() => (window as any).given as { file: number; from: number; at: number; until: number }[])
  const given = told.filter(({ at, until, from }) => until > at + 0.002 && from < 0.04)
  const times = (file: string, sound: string) => { const bytes = bytesOf(file, sound); return given.filter((it) => it.file === bytes).map((it) => it.at).sort((a, b) => a - b) }
  // The bass plays all eighths of the day, and the music box every beat of the night. In between there is a record that stops.
  const bass = times('vessel', 'bass'), box = times('vessel', 'box'), dusk = box[0]!, dawn = box.at(-1)! + 1
  const parts = (list: number[], count: number, most: number) => list.flatMap((at, i) => (list[i + 1]! - at < most ? Array.from({ length: count }, (_, k) => at + ((list[i + 1]! - at) * k) / count) : [at]))
  // It goes on from its middle. In front it has the silence of all MP3s and two frames.
  const record = told.find((it) => it.file === bytesOf('vessel', 'stop'))!, slow = record.at - record.from + 1105 / 32_000 + 2 / 120
  const slowing = Array.from({ length: 8 }, (_, i) => slow + slowedAt((i / 4) * TEMPO.awake) / 120).filter(Number.isFinite), stops = slowing.at(-1)! + 0.1
  const grid = [...parts(bass, 2, 2), ...slowing, ...parts(box, 4, 1.3)]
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

test('on the way to sleep and back the picture never stands still and never jumps', async ({ page }) => {
  test.setTimeout(90_000)
  await page.goto('/inside')
  await page.waitForFunction(() => document.querySelector<HTMLElementTagNameMap['bloddie-player']>('#vessel')!.player?.info)
  const { way, day, seams } = await page.evaluate(async () => {
    const it = document.querySelector('#vessel') as HTMLElementTagNameMap['bloddie-player'], player = it.player!, canvas = (it.shadowRoot ?? it).querySelector('canvas')!
    const parts = Object.fromEntries(player.info!.markers.map(({ name, start, duration }) => [name, { start, end: start + duration }]))
    player.stateMachineStop(); player.setSegment(null); player.pause()
    const W = 80, H = 50, small = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true })!
    const refresh = () => new Promise(requestAnimationFrame)
    const between = (a: Uint8ClampedArray, b: Uint8ClampedArray) => { let sum = 0; for (let i = 0; i < a.length; i += 4) sum += Math.abs(a[i]! - b[i]!); return sum / (W * H) }
    let picture = new Uint8ClampedArray(W * H * 4)
    /** The picture of a frame, which is another than the one before, or it has had time enough for that. */
    const at = async (frame: number) => {
      const before = picture
      player.seek(frame)
      for (let i = 0; i < 30 && !between(before, picture); i++) {
        await refresh()
        small.clearRect(0, 0, W, H); small.drawImage(canvas, 0, 0, W, H)
        picture = small.getImageData(0, 0, W, H).data as typeof picture
      }
      return picture
    }
    /** How much moves in each thirtieth of a second. */
    const moves = async (from: number, to: number) => { const all: number[] = []; let last = await at(from); for (let t = from + 4; t <= to; t += 4) { const next = await at(t); all.push(between(last, next)); last = next }; return all }
    await at(parts['phrase 1']!.start)
    const day = await moves(parts['phrase 1']!.start, parts['phrase 1']!.start + 75), way = await moves(parts.slowing!.start, parts['night 1']!.end)
    const seams: Record<string, number> = {}
    for (const [a, b] of [['phrase 1', 'slowing'], ['slowing', 'night 0'], ['night 4', 'morning 0'], ['night 7', 'morning 3'], ['morning 0', 'phrase 1'], ['morning 3', 'phrase 8']] as const) seams[`${a}, ${b}`] = between(await at(parts[a]!.end - 1), await at(parts[b]!.start))
    return { way, day, seams }
  })
  const list = way.map((it) => it.toFixed(1)).join(' '), most = Math.max(...day)
  expect(Math.min(...way), list).toBeGreaterThan(0.4)
  expect(Math.max(...way), list).toBeLessThan(most * 1.2)
  for (const [where, it] of Object.entries(seams)) expect(it, where).toBeLessThan(most / 2)
})
