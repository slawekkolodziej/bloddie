/** The sea at the end of the page: a shark eats the pointer there, and visitors must always get it back. */
import { expect, test as base, type Browser, type Page } from '@playwright/test'
import { serve } from '../scripts/serve.ts'
import { dive, off, toTheEnd, until, words } from './shark.ts'

const test = base.extend<{ said: string[] }, { url: string }>({
  url: [async ({}, use) => { const server = await serve(process.env.DIST); await use(server.url); server.close() }, { scope: 'worker' }],
  baseURL: async ({ url }, use) => use(url),
  said: [async ({ page }, use) => {
    const said: string[] = []
    page.on('console', (message) => { if (/error|warning/.test(message.type())) said.push(message.text()) })
    page.on('pageerror', (error) => said.push(`${error}`))
    await use(said)
    expect(said).toEqual([])
  }, { auto: true }],
})
test.describe.configure({ timeout: 90_000 })

/** Over the water, on what is written there, on a link, and on a button far away. */
const cursors = (page: Page) => page.evaluate(() => [document.querySelector('#sea')!.shadowRoot!.querySelector('canvas')!, document.querySelector('.sea p')!, document.querySelector('.sea a')!, document.querySelector('main button')!].map((it) => getComputedStyle(it).cursor))
const THERE = ['default', 'default', 'pointer', 'pointer'], GONE = ['none', 'none', 'none', 'none']
/** Nothing stays behind on the page. */
const tidy = async (page: Page) => {
  expect(await cursors(page)).toEqual(THERE)
  await expect(page.locator('.spat')).toHaveCount(0)
  await expect(page.locator('html')).not.toHaveClass(/eaten/)
}
/** Lets the shark have the pointer. */
async function lose(page: Page) {
  const it = await dive(page)
  await page.mouse.move(...it.at(0.3, 0.5))
  expect(await cursors(page)).toEqual(THERE)
  await page.mouse.click(...it.at(0.3, 0.5))
  await page.waitForFunction(() => document.querySelector('.eaten'), undefined, { timeout: 10_000 })
  expect(await cursors(page)).toEqual(GONE)
  return it
}
const found = (page: Page, timeout = 5000) => page.waitForFunction(() => !document.querySelector('.eaten'), undefined, { polling: 'raf', timeout })

test('the shark eats the pointer, and it stays gone on the whole page until it has flown back to where one is by then', async ({ page }) => {
  const { at, states } = await lose(page)
  await page.evaluate(() => {
    const seen: number[][] = ((window as any).seen = []), start = performance.now()
    let real = [0, 0]
    addEventListener('pointermove', (event) => { if (event.isTrusted) real = [event.clientX, event.clientY] }, true)
    const look = () => {
      if (!document.querySelector('.eaten')) return void ((window as any).gone = performance.now() - start)
      const arrow = document.querySelector<SVGElement>('.spat')
      if (arrow) { const { e, f, b, a } = new DOMMatrix(getComputedStyle(arrow).transform); seen.push([Math.hypot(e - real[0]!, f - real[1]!), Math.atan2(b, a) * 57.3]) }
      requestAnimationFrame(look)
    }
    look()
  })
  // Whoever looks for it out of the sea and shakes the mouse gets it no sooner.
  for (const spot of [[400, 5], at(0.7, 0.4), [700, 30], at(0.2, 0.7), [420, 60]] as [number, number][]) {
    await page.mouse.move(...spot, { steps: 5 })
    expect(await cursors(page)).toEqual(GONE)
  }
  await found(page)
  await tidy(page)
  const { seen, gone } = await page.evaluate(() => ({ seen: (window as any).seen as number[][], gone: (window as any).gone as number }))
  expect(gone).toBeGreaterThan(2000)
  // It has come a long way, turning, and is upright and on the spot when the real one takes its place.
  expect(seen.length).toBeGreaterThan(3)
  expect(seen[0]![0]).toBeGreaterThan(100)
  expect(seen.at(-1)![0]).toBeLessThan(seen[0]![0]! / 3)
  expect(Math.abs(seen.at(-1)![1]!)).toBeLessThan(60)
  expect(await states()).toEqual(expect.arrayContaining(['lurk', 'leap', 'shut', 'gulp', 'chew', 'yuck']))
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})

test('a key brings the pointer back at once, also while it flies', async ({ page }) => {
  const { at } = await lose(page)
  await page.keyboard.press('Shift')
  await tidy(page)
  await page.waitForTimeout(6000)
  await page.mouse.click(...at(0.3, 0.5))
  await page.waitForFunction(() => document.querySelector('.spat'), undefined, { polling: 'raf', timeout: 20_000 })
  await page.keyboard.press('Shift')
  await tidy(page)
})

test('scrolling keeps the pointer gone, but it is back when the sea is out of view', async ({ page }) => {
  await lose(page)
  await page.evaluate(() => scrollBy({ top: -200, behavior: 'instant' }))
  await page.waitForTimeout(200)
  expect(await cursors(page)).toEqual(GONE)
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
  await found(page, 1500)
  await tidy(page)
})

test('a player that is stuck does not keep the pointer', async ({ page }) => {
  await lose(page)
  await page.locator('#sea').evaluate((it: any) => it.pause())
  const start = Date.now()
  await found(page, 8000)
  expect(Date.now() - start).toBeGreaterThan(3000)
  await tidy(page)
})

for (const [why, [x, y]] of [['is too high', [0.3, 0.2]], ['has left the water', [0.3, -0.2]]] as const) test(`the shark snaps at nothing if the pointer ${why}`, async ({ page }) => {
  const { at, states } = await dive(page)
  await page.mouse.move(...at(0.3, 0.45))
  await page.mouse.click(...at(0.3, 0.45))
  await page.mouse.move(...at(x, y), { steps: 3 })
  await expect.poll(states, { timeout: 12_000 }).toContain('huh')
  await page.waitForTimeout(500)
  expect(await states()).not.toContain('gulp')
  expect(await page.evaluate(() => (window as any).lost)).toBe(false)
  await tidy(page)
})

const isLost = (page: Page) => page.evaluate(() => !!document.querySelector('.eaten'))

for (const [width, height] of [[390, 844], [1280, 800], [3840, 1300]] as const) test(`whoever holds still has the tip of the pointer between its teeth, at ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height })
  const { at, unit } = await dive(page)
  // It looks to the left first, and later to where it has turned meanwhile. Not at the drop, as that is of the same white.
  for (const todo = [at(0.12, 0.5), at(0.8, 0.4), at(0.2, 0.7), at(0.9, 0.9), at(0.15, 0.36)]; todo.length;) {
    const spot = todo[0]!
    await page.mouse.move(...spot)
    await page.mouse.click(...spot)
    await until(page, 'shut')
    const far = await off(page, spot, unit)
    // The teeth are 27 to each side of their middle.
    if (far !== undefined) { expect(far, `${spot}`).toBeLessThan(20); todo.shift() }
    expect(await until(page, 'gulp', 'huh'), `${spot}`).toBe('gulp')
    expect(await isLost(page), `${spot}`).toBe(true)
    await page.keyboard.press('Shift')
    await until(page, 'gone')
    await page.locator('#sea').evaluate((it: any) => it.play())
    await page.waitForTimeout(300)
  }
})

/** A click, where the pointer goes when the shark is so far, and what it has in its mouth each time it bites. */
type Way = [name: string, click: [number, number], moves: [when: string, to: [number, number]][], bites: ('gulp' | 'huh')[]]
for (const [name, click, moves, bites] of [
  // What a visitor did in Safari. The second and the fourth time the shark came up where the pointer had been, and took it from far away.
  ['holds still', [0.84, 0.36], [], ['gulp']],
  ['runs to the right while the shark comes up', [0.27, 0.5], [['lurk', [0.29, 0.49]], ['leap', [0.63, 0.5]]], ['huh', 'gulp']],
  ['wanders while the shark is under water', [0.1, 0.5], [['lurk', [0.26, 0.52]]], ['gulp']],
  ['runs to the edge while the shark is up', [0.66, 0.5], [['leap', [0.25, 0.5]], ['huh', [0.05, 0.49]]], ['huh', 'gulp']],
  // It tries once more, and then it gives up.
  ['is always faster', [0.3, 0.5], [['leap', [0.7, 0.5]], ['huh', [0.72, 0.5]], ['leap', [0.2, 0.6]]], ['huh', 'huh']],
  ['is only a little beside the mouth', [0.3, 0.5], [['leap', [0.34, 0.5]]], ['huh', 'gulp']],
  ['is above the reach of the shark', [0.3, 0.5], [['leap', [0.3, 0.2]]], ['huh']],
] as Way[]) test(`the shark has only what is in its mouth: the pointer ${name}`, async ({ page }) => {
  const { at, unit } = await dive(page), did: string[] = [], todo = [...moves]
  let real = at(...click), far: number | undefined
  await page.mouse.move(...real)
  await page.mouse.click(...real)
  for (let now = ''; now !== 'gone';) {
    now = (await until(page, ...(todo.length ? [todo[0]![0]] : []), 'shut', 'gulp', 'huh', 'gone'))!
    if (now === 'shut') far = await off(page, real, unit)
    if (now === 'gulp' || now === 'huh') {
      did.push(now)
      expect(await isLost(page), now).toBe(now === 'gulp')
      if (far !== undefined) now === 'gulp' ? expect(far).toBeLessThan(20) : expect(far).toBeGreaterThan(20)
      if (now === 'huh') expect(await cursors(page)).toEqual(THERE)
    }
    if (now === todo[0]?.[0]) await page.mouse.move(...(real = at(...todo.shift()![1])))
  }
  expect(did).toEqual(bites)
  expect(todo).toEqual([])
})

test('letters around the pointer go along with it, and come out with it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 780 })
  await dive(page)
  const before = await words(page)
  // Both beside the links. The third text is below the picture in a window this narrow, and only a finger gets the shark there.
  for (const [which, right, down] of [[0, 60, 0.25], [1, 60, 0.25]] as const) {
    const { x, y, height } = (await page.locator('.sea p').nth(which).boundingBox())!
    await page.mouse.move(x + right, y + height * down)
    await page.mouse.click(x + right, y + height * down)
    await expect.poll(() => page.locator('.hole').count(), { timeout: 10_000 }).toBeGreaterThan(3)
    expect(await cursors(page)).toEqual(GONE)
    await expect(page.locator('.air')).toHaveCount(1, { timeout: 4500 })
    await found(page, 2000)
    // The pointer still is over the water, so the shark may be back already. It leaves the letters alone until all are home.
    await expect(page.locator('.hole, .air')).toHaveCount(0, { timeout: 5000 })
    await page.keyboard.press('Shift')
    await page.mouse.move(200, 5)
    expect(await words(page)).toEqual(before)
    await tidy(page)
  }
})

test('links are links and text can be selected, but a click on the text is one on the water', async ({ page }) => {
  const { states } = await dive(page)
  await page.evaluate(() => document.querySelector('.sea a')!.addEventListener('click', (event) => { event.preventDefault(); (window as any).followed = true }))
  await page.locator('.sea a').first().click()
  expect(await page.evaluate(() => (window as any).followed)).toBe(true)
  const { x, y } = (await page.locator('.sea p').last().boundingBox())!
  await page.mouse.move(x + 3, y + 12)
  await page.mouse.down()
  await page.mouse.move(x + 200, y + 13, { steps: 6 })
  await page.mouse.up()
  expect((await page.evaluate(() => `${getSelection()}`)).length).toBeGreaterThan(10)
  await page.waitForTimeout(1500)
  expect(await states()).not.toContain('lurk')
  await page.mouse.click(x + 150, y + 12)
  await expect.poll(states, { timeout: 10_000 }).toContain('gulp')
  // One does not see the pointer now, but it works.
  await page.evaluate(() => { (window as any).followed = false })
  await page.locator('.sea a').first().click()
  expect(await page.evaluate(() => (window as any).followed)).toBe(true)
})

/** A page on a phone. Firefox has no phones, but fingers. */
const phone = async (browser: Browser, name: string, url: string, width = 402, height = 874) =>
  (await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: name !== 'firefox', baseURL: url })).newPage()
/** Taps on the text over the sea, and waits until the shark has some of it. */
async function feed(page: Page) {
  const it = await dive(page), before = await words(page)
  await page.locator('.more p').tap()
  await page.waitForSelector('.hole', { state: 'attached', timeout: 10_000 })
  return { ...it, before }
}

/** How many letters are gone. */
const eaten = (page: Page) => page.locator('.hole').count()
/** All of them are where they were, and so is the page's HTML. */
async function whole(page: Page, before: Awaited<ReturnType<typeof words>>, timeout: number) {
  await expect(page.locator('.hole, .air')).toHaveCount(0, { timeout })
  expect(await words(page)).toEqual(before)
}

for (const width of [375, 390, 402, 430]) test(`with every tap the shark has more letters, and 10 seconds after the last one all fly home, at ${width} px`, async ({ browser, browserName, url }) => {
  const page = await phone(browser, browserName, url, width), { at, unit, states } = await dive(page), before = await words(page)
  const middle = async (what: string, down = 0.5, right = 0.5) => { const { x, y, width, height } = (await page.locator(what).boundingBox())!; return [x + width * right, y + height * down] as const }
  let gone = 0, last = 0
  // The link is in the middle of the first text on the sea, so that one is tapped further to the left. The second one has more of them.
  for (const spot of [await middle('#more'), await middle('.more p'), at(0.6, 0.45), at(0.1, 0.62), await middle('.sea p >> nth=0', 0.5, 0.2), await middle('.sea p >> nth=2', 0.8, 0.3)]) {
    await page.touchscreen.tap(...spot)
    await until(page, 'shut')
    last = Date.now()
    // They are gone where its teeth are, and neither the page nor who reads it aloud knows.
    const holes = await page.locator('.hole').evaluateAll((all) => all.map((it) => { const { x, y, width, height } = it.getBoundingClientRect(); return [x + width / 2, y + height / 2] as const }))
    const now = await words(page), more = holes.length - gone
    expect([now.text, now.places, now.high]).toEqual([before.text, before.places, before.high])
    expect(more, `${spot}`).toBeGreaterThan(3)
    expect(more, `${spot}`).toBeLessThan(15)
    // It has never missed, and nothing has come back.
    expect(await states()).not.toContain('huh')
    if (!gone) { const far = await off(page, [0, 1].map((i) => holes.reduce((sum, it) => sum + it[i]!, 0) / holes.length) as [number, number], unit); if (far !== undefined) expect(far).toBeLessThan(30) }
    gone = holes.length
    await page.locator('#sea').evaluate((it: any) => it.play())
    await page.waitForTimeout(700)
  }
  await page.waitForTimeout(Math.max(0, 9000 - (Date.now() - last)))
  expect(await eaten(page)).toBe(gone)
  await page.waitForSelector('.air[aria-hidden=true]', { state: 'attached', timeout: 8000 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  // It takes about two seconds. After seven all of it is back in any case.
  await whole(page, before, 9000)
  expect(await page.evaluate(() => (window as any).lost)).toBe(false)
  await page.context().close()
})

test('one can feed it all of the text, then it burps, and all of that comes back', async ({ browser, browserName, url }) => {
  test.setTimeout(180_000)
  const page = await phone(browser, browserName, url), { at, states } = await dive(page), before = await words(page), all = before.text.join('').replace(/\s/g, '').length
  await page.evaluate(() => document.querySelector('.sea a')!.addEventListener('click', (event) => { event.preventDefault(); (window as any).followed = true }))
  for (let i = 0; i < 90 && (await eaten(page)) < all; i++) {
    await page.touchscreen.tap(...at([0.2, 0.7, 0.45][i % 3]!, [0.2, 0.6][i % 2]!))
    await page.waitForTimeout(1000)
  }
  expect(await eaten(page)).toBe(all)
  const now = await words(page)
  expect([now.text, now.places, now.high]).toEqual([before.text, before.places, before.high])
  // A link is where it was, also without its letters.
  await page.locator('.sea a').first().tap()
  expect(await page.evaluate(() => (window as any).followed)).toBe(true)
  await page.touchscreen.tap(...at(0.5, 0.5))
  await expect.poll(states, { timeout: 8000 }).toContain('burp')
  expect(await eaten(page)).toBe(all)
  await expect(page.locator('.air')).toHaveCount(1, { timeout: 15_000 })
  await whole(page, before, 9000)
  await page.context().close()
})

test('the sea is as deep as the text on it needs, or else the shark is cut off', async ({ page }) => {
  await page.goto('/')
  for (const width of [280, 320, 360, 402, 430, 560, 700, 779, 900, 1440, 3840]) {
    await page.setViewportSize({ width, height: 800 })
    const [end, deep] = await page.evaluate(() => ['footer', '#sea'].map((it) => document.querySelector(it)!.getBoundingClientRect().bottom))
    expect(deep, `at ${width}`).toBeGreaterThanOrEqual(end! - 0.5)
  }
})

test('of quick taps one is kept, and no more', async ({ browser, browserName, url }) => {
  const page = await phone(browser, browserName, url), { at, states } = await dive(page)
  for (let i = 0; i < 6; i++) { await page.touchscreen.tap(...at(0.2 + i * 0.1, 0.6)); await page.waitForTimeout(60) }
  await page.waitForTimeout(6000)
  expect((await states()).filter((it) => it === 'shut')).toHaveLength(2)
  await page.context().close()
})

for (const [why, what] of [
  ['the page is hidden', () => document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))],
  ['the player fails', () => document.querySelector('#sea')!.dispatchEvent(new Event('error'))],
  ['the sea is out of view', () => { (document.querySelector('#sea') as any).pause(); scrollTo({ top: 0, behavior: 'instant' }) }],
  ['somebody presses a key', () => dispatchEvent(new KeyboardEvent('keydown', { key: 'f' }))],
] as [string, () => void][]) test(`the letters are back at once if ${why}`, async ({ browser, browserName, url }) => {
  const page = await phone(browser, browserName, url), { before } = await feed(page)
  await page.waitForTimeout(1000)
  expect(await eaten(page)).toBeGreaterThan(3)
  await page.evaluate(what)
  await whole(page, before, 700)
  await page.context().close()
})

test('the letters are back at once if the phone is turned', async ({ browser, browserName, url }) => {
  const page = await phone(browser, browserName, url), { before } = await feed(page)
  await page.setViewportSize({ width: 874, height: 402 })
  await expect(page.locator('.hole, .air')).toHaveCount(0, { timeout: 700 })
  expect((await words(page)).html).toEqual(before.html)
  await page.context().close()
})

test('the letters are back some seconds later if the player is stuck', async ({ browser, browserName, url }) => {
  const page = await phone(browser, browserName, url), { before } = await feed(page)
  await page.locator('#sea').evaluate((it: any) => it.pause())
  await page.waitForTimeout(8000)
  expect(await eaten(page)).toBeGreaterThan(3)
  await whole(page, before, 12_000)
  await page.context().close()
})

test('who selects text with holes in it has all of it, and still has it when the letters are back', async ({ browser, browserName, url }) => {
  const page = await phone(browser, browserName, url), { before } = await feed(page), selected = () => page.evaluate(() => `${getSelection()}`.trim())
  await page.evaluate(() => getSelection()!.selectAllChildren(document.querySelector('.more p')!))
  expect(await selected()).toBe(before.text[1])
  await expect(page.locator('.air')).toHaveCount(1, { timeout: 15_000 })
  await expect(page.locator('.hole, .air')).toHaveCount(0, { timeout: 9000 })
  expect(await selected()).toBe(before.text[1])
  await page.evaluate(() => getSelection()!.removeAllRanges())
  await expect.poll(() => words(page)).toEqual(before)
  await page.context().close()
})

test('a finger on a link follows that, and one that stays selects text: no shark', async ({ browser, browserName, url }) => {
  const page = await phone(browser, browserName, url), { states } = await dive(page), before = await words(page)
  await page.evaluate(() => document.querySelector('.sea a')!.addEventListener('click', (event) => { event.preventDefault(); (window as any).followed = true }))
  await page.locator('.sea a').first().tap()
  await expect.poll(() => page.evaluate(() => (window as any).followed)).toBe(true)
  // What is above the sea, but in its box, is still there for a finger.
  expect(await page.locator('main a').last().evaluate((it) => { it.scrollIntoView({ block: 'center', behavior: 'instant' }); const { x, y, width, height } = it.getBoundingClientRect(); return document.elementFromPoint(x + width / 2, y + height / 2)?.closest('a') === it })).toBe(true)
  await page.waitForTimeout(1500)
  expect(await states()).not.toContain('lurk')
  await toTheEnd(page)
  // What is selected when it bites stays.
  // First listen, then call it.
  await Promise.all([until(page, 'lurk'), page.locator('.more p').tap()])
  await page.evaluate(() => getSelection()!.selectAllChildren(document.querySelector('.more p')!))
  expect(await until(page, 'gulp', 'huh')).toBe('huh')
  expect(await words(page)).toEqual(before)
  await page.context().close()
})

test('a finger that scrolls over the water or the text never calls the shark', async ({ browser, browserName, url }) => {
  test.skip(browserName !== 'chromium', 'only there a test can scroll with a finger')
  const page = await phone(browser, browserName, url), { at, states } = await dive(page), client = await page.context().newCDPSession(page)
  const touch = (type: string, ...touchPoints: { x: number; y: number }[]) => client.send('Input.dispatchTouchEvent' as any, { type, touchPoints } as any)
  const text = (await page.locator('.more p').boundingBox())!
  for (const [x, y] of [at(0.5, 0.5), [text.x + 60, text.y + 20]] as const) {
    await toTheEnd(page)
    const before = await page.evaluate(() => scrollY)
    await touch('touchStart', { x, y })
    for (let i = 1; i <= 25; i++) { await touch('touchMove', { x: x + i, y: y + i * 12 }); await page.waitForTimeout(16) }
    await touch('touchEnd')
    expect(await page.evaluate(() => scrollY)).toBeLessThan(before - 200)
    await page.waitForTimeout(600)
  }
  await toTheEnd(page)
  await page.waitForTimeout(1000)
  expect(await states()).not.toContain('lurk')
  await page.context().close()
})

test('nothing of the sea is loaded before one is near, and nothing moves when it comes', async ({ page }) => {
  const loaded: string[] = []
  page.on('request', (request) => loaded.push(request.url()))
  const late = () => loaded.filter((it) => /\/(sea|reel|acts)\b[^/]*\.(js|wasm|rivb)/.test(it))
  await page.addInitScript(() => {
    const shifts: number[] = ((window as any).shifts = [])
    if (PerformanceObserver.supportedEntryTypes.includes('layout-shift')) new PerformanceObserver((list) => shifts.push(...list.getEntries().map((it) => (it as any).value))).observe({ type: 'layout-shift', buffered: true })
  })
  await page.goto('/')
  await page.locator('#benchmarks').evaluate((it) => it.scrollIntoView({ behavior: 'instant' }))
  await page.waitForTimeout(1000)
  expect(late()).toEqual([])
  const box = () => page.locator('#sea').evaluate((it) => { const { top, height } = it.getBoundingClientRect(); return [top + scrollY, height, document.documentElement.scrollHeight].map(Math.round) })
  const picture = page.locator('#sea img'), before = await box()
  await toTheEnd(page)
  // It is there until there is something to take its place.
  await expect.poll(() => picture.evaluate((it: HTMLImageElement) => it.complete && it.naturalWidth > 0), { intervals: [20] }).toBe(true)
  await expect(picture).toHaveCSS('visibility', 'hidden', { timeout: 20_000 })
  expect(late().length).toBeGreaterThan(2)
  expect(await box()).toEqual(before)
  expect(await page.evaluate(() => (window as any).shifts)).toEqual([])
})

test('who wants less motion sees the picture, and nobody is asked to touch it', async ({ browser, url }) => {
  const page = await (await browser.newContext({ reducedMotion: 'reduce', hasTouch: true, baseURL: url })).newPage(), loaded: string[] = []
  page.on('request', (request) => loaded.push(request.url()))
  await page.goto('/')
  await toTheEnd(page)
  await page.waitForTimeout(1500)
  await expect(page.locator('#sea img')).toBeVisible()
  await expect(page.locator('.more .hint')).toBeHidden()
  const before = await words(page)
  await page.locator('.more p').tap()
  await page.waitForTimeout(1500)
  expect(await words(page)).toEqual(before)
  expect(loaded.filter((it) => /\/(sea|reel|acts)\b[^/]*\.(js|wasm|rivb)/.test(it))).toEqual([])
  // One shared player, no second Rive page script.
  expect(loaded.filter((it) => /\/riv[^/]*\.js/.test(it))).toEqual([])
  await page.context().close()
})

test('for the keyboard and for screen readers the sea is one picture on the way', async ({ page, browserName }) => {
  await dive(page)
  await expect(page.locator('footer').getByRole('img')).toHaveCount(1)
  await expect(page.locator('#sea')).toHaveAttribute('aria-label', /^A drop floats/)
  test.skip(browserName === 'webkit', 'Safari leaves out links, unless one asks for them')
  await page.locator('main a').last().focus()
  await page.keyboard.press('Tab')
  await expect(page.locator('.sea a').first()).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(page.locator('main a').last()).toBeFocused()
})
