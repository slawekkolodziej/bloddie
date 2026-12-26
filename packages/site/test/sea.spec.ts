/** The sea at the end of the page: a shark eats the pointer there, and visitors must always get it back. */
import { expect, test as base, type Page } from '@playwright/test'
import { serve } from '../scripts/serve.ts'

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

const toTheEnd = (page: Page) => page.evaluate(() => scrollTo({ top: 1e6, behavior: 'instant' }))

/** Goes to the end of the page and waits until the player has taken over from the picture. */
async function dive(page: Page) {
  await page.goto('/')
  await toTheEnd(page)
  await expect(page.locator('#sea img')).toHaveCSS('visibility', 'hidden', { timeout: 20_000 })
  await page.locator('#sea').evaluate((it) => {
    const all: string[] = ((window as any).states = [])
    it.addEventListener('stateMachineStateEntered', (event) => all.push((event as CustomEvent).detail.state))
  })
  const { x, y, width, height } = (await page.locator('#sea').boundingBox())!
  return {
    at: (part: number, down: number) => [x + width * part, y + height * down] as const,
    /** What the shark has done since. */
    states: () => page.evaluate(() => (window as any).states as string[]),
  }
}
/** Over the water, on what is written there, and on a link. */
const cursors = (page: Page) => page.evaluate(() => [document.querySelector('#sea')!.shadowRoot!.querySelector('canvas')!, document.querySelector('.sea p')!, document.querySelector('.sea a')!].map((it) => getComputedStyle(it).cursor))
const THERE = ['default', 'default', 'pointer'], GONE = ['none', 'none', 'pointer']

test('a click makes the pointer disappear, and it is back by itself', async ({ page }) => {
  const { at, states } = await dive(page)
  await page.mouse.move(...at(0.3, 0.5))
  expect(await cursors(page)).toEqual(THERE)
  await page.mouse.click(...at(0.3, 0.5))
  await expect.poll(() => cursors(page), { timeout: 10_000 }).toEqual(GONE)
  await expect.poll(() => cursors(page), { timeout: 5000 }).toEqual(THERE)
  expect(await states()).toEqual(expect.arrayContaining(['lurk', 'eat', 'chew', 'yuck']))
})

for (const [when, act] of [
  ['one leaves the water', async (page: Page) => page.mouse.move(300, 5)],
  ['one presses a key', async (page: Page) => page.keyboard.press('Shift')],
  ['the shark never says that it is done', async (page: Page) => page.locator('#sea').evaluate((it: any) => it.pause())],
] as const) test(`the pointer is back when ${when}`, async ({ page }) => {
  const { at } = await dive(page)
  await page.mouse.move(...at(0.3, 0.5))
  await page.mouse.click(...at(0.3, 0.5))
  await page.waitForFunction(() => document.querySelector('footer.eaten'), undefined, { timeout: 10_000 })
  const start = Date.now()
  await act(page)
  await expect.poll(() => cursors(page), { intervals: [50], timeout: 5000 }).toEqual(THERE)
  if (!when.includes('never')) expect(Date.now() - start).toBeLessThan(1000)
})

test('links are links and text can be selected, but a click on the text is one on the water', async ({ page }) => {
  const { states } = await dive(page)
  await page.evaluate(() => document.querySelector('.sea a')!.addEventListener('click', (event) => { event.preventDefault(); (window as any).followed = true }))
  await page.locator('.sea a').click()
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
  await expect.poll(states, { timeout: 10_000 }).toContain('eat')
})

test('a finger scrolls over the water, and after a tap no pointer is hidden', async ({ browser, browserName, url }) => {
  test.skip(browserName !== 'chromium', 'only there a test can scroll with a finger')
  const page = await (await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, baseURL: url })).newPage()
  const { at, states } = await dive(page)
  await page.evaluate(() => new MutationObserver(() => { if (document.querySelector('.eaten')) (window as any).hidden_ = true }).observe(document.querySelector('footer')!, { attributes: true }))
  await page.touchscreen.tap(...at(0.3, 0.6))
  await expect.poll(states, { timeout: 12_000 }).toContain('relic')
  expect(await page.evaluate(() => (window as any).hidden_)).toBeUndefined()
  const before = await page.evaluate(() => scrollY), [x, y] = at(0.5, 0.5)
  const client = await page.context().newCDPSession(page)
  const touch = (type: string, ...touchPoints: { x: number; y: number }[]) => client.send('Input.dispatchTouchEvent' as any, { type, touchPoints } as any)
  await touch('touchStart', { x, y })
  for (let i = 1; i <= 25; i++) { await touch('touchMove', { x: x + i, y: y + i * 12 }); await page.waitForTimeout(16) }
  await touch('touchEnd')
  expect(await page.evaluate(() => scrollY)).toBeLessThan(before - 200)
  await page.context().close()
})

test('nothing of the sea is loaded before one is near, and nothing moves when it comes', async ({ page }) => {
  const loaded: string[] = []
  page.on('request', (request) => loaded.push(request.url()))
  const late = () => loaded.filter((it) => /\/(sea|acts)\b[^/]*\.(js|wasm|rivb)/.test(it))
  await page.addInitScript(() => {
    const shifts: number[] = ((window as any).shifts = [])
    if (PerformanceObserver.supportedEntryTypes.includes('layout-shift')) new PerformanceObserver((list) => shifts.push(...list.getEntries().map((it) => (it as any).value))).observe({ type: 'layout-shift', buffered: true })
  })
  await page.goto('/')
  await page.locator('#vital').evaluate((it) => it.scrollIntoView({ behavior: 'instant' }))
  await page.waitForTimeout(1000)
  expect(late()).toEqual([])
  const box = () => page.locator('#sea').evaluate((it) => { const { top, height } = it.getBoundingClientRect(); return [top + scrollY, height, document.documentElement.scrollHeight].map(Math.round) })
  const picture = page.locator('#sea img'), before = await box()
  await toTheEnd(page)
  // It is there until there is something to take its place.
  await expect.poll(() => picture.evaluate((it: HTMLImageElement) => it.complete && it.naturalWidth > 0), { intervals: [20] }).toBe(true)
  await expect(picture).toHaveCSS('visibility', 'hidden', { timeout: 20_000 })
  expect(late().length).toBeGreaterThan(3)
  expect(await box()).toEqual(before)
  expect(await page.evaluate(() => (window as any).shifts)).toEqual([])
})

test('who wants less motion sees the picture, and nobody is asked to touch it', async ({ browser, url }) => {
  const page = await (await browser.newContext({ reducedMotion: 'reduce', baseURL: url })).newPage(), loaded: string[] = []
  page.on('request', (request) => loaded.push(request.url()))
  await page.goto('/')
  await toTheEnd(page)
  await page.waitForTimeout(1500)
  await expect(page.locator('#sea img')).toBeVisible()
  await expect(page.locator('.more .hint')).toBeHidden()
  expect(loaded.filter((it) => /\/(sea|acts)\b[^/]*\.(js|wasm|rivb)/.test(it))).toEqual([])
  // Both players call theirs the same.
  expect(loaded.filter((it) => /\/page\.[^/]*js/.test(it))).toHaveLength(1)
  await page.context().close()
})

test('for the keyboard and for screen readers the sea is one picture on the way', async ({ page, browserName }) => {
  await dive(page)
  await expect(page.locator('footer').getByRole('img')).toHaveCount(1)
  await expect(page.locator('#sea')).toHaveAttribute('aria-label', /^A drop floats/)
  test.skip(browserName === 'webkit', 'Safari leaves out links, unless one asks for them')
  await page.locator('a.more').focus()
  await page.keyboard.press('Tab')
  await expect(page.locator('.sea a')).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(page.locator('a.more')).toBeFocused()
})
