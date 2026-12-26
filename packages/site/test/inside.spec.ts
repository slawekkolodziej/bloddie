/** The drop in the name, for who holds it. */
import { expect, test as base, type Page } from '@playwright/test'
import { listen } from '../../player/test/chirp.ts'
import { serve } from '../scripts/serve.ts'

const test = base.extend<{ said: string[] }, { url: string }>({
  url: [async ({}, use) => { const server = await serve(process.env.DIST); await use(server.url); server.close() }, { scope: 'worker' }],
  baseURL: async ({ url }, use) => use(url),
  said: [async ({ page }, use) => {
    const said: string[] = []
    page.on('console', (message) => { 
      // Firefox says that when the machine is slow and a test looks at the frame while it loads.
      if (/error|warning/.test(message.type()) && !message.text().includes('Layout was forced before the page was fully loaded')) said.push(message.text())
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
/** The page in the frame. It writes down where the machine has been. */
async function visit(page: Page) {
  const frame = (await (await page.waitForSelector('iframe.open', { state: 'attached' })).contentFrame())!
  await frame.evaluate(() => {
    const seen: string[] = ((window as any).seen = [])
    document.querySelector('#vessel')!.addEventListener('stateMachineStateEntered', (event) => seen.push((event as CustomEvent).detail.state))
  })
  const been = (state: string) => expect.poll(() => frame.evaluate(() => (window as any).seen as string[]), { timeout: 25_000 }).toContain(state)
  return { frame, been, level: () => frame.evaluate(() => window.heard().level) }
}

test('holding the drop leads inside, where everybody can be poked and heard, and out again', async ({ page }) => {
  await page.addInitScript(listen)
  const loaded: string[] = []
  page.on('request', (request) => loaded.push(request.url()))
  const at = await drop(page)
  expect(loaded.filter((url) => /inside|egg|engine|\.lottie/.test(url))).toEqual([])
  await page.mouse.move(...at)
  await page.mouse.down()
  const { frame, been, level } = await visit(page)
  await been('burst')
  await page.mouse.up()
  await been('inside')
  await expect.poll(level).toBeGreaterThan(0.02)
  const { width, height } = page.viewportSize()!, one = Math.max(width, height) / 1600
  for (const [who, x, y] of [['red', 560, 850], ['drop', 860, 1060], ['white', 1010, 640], ['germ', 600, 540]] as const) {
    await page.mouse.click(width / 2 + (x - 800) * one, height / 2 + (y - 800) * one)
    await been(who)
    await page.waitForTimeout(300)
  }
  // Whoever has met them all.
  await been('dance')
  await frame.locator('#mute').click()
  await expect.poll(level).toBe(0)
  await page.keyboard.press('Escape')
  // It takes two seconds, and more where the processor has to draw all of the window.
  await expect(page.locator('iframe')).toHaveCount(0, { timeout: 20_000 })
  await expect(page.locator('[inert]')).toHaveCount(0)
  await expect(page.locator('.egg')).toContainText('You have been inside')
})

test('the drop leaves from where it is in the name, however fast it arrives', async ({ page }) => {
  const at = await drop(page)
  for (const late of [0, 300]) {
    if (late) await page.route(/inside|engine|machine/, async (route) => { await new Promise((done) => setTimeout(done, late)); await route.continue() })
    // Where it is as soon as its frame can be seen.
    const first = page.evaluate(() => new Promise<[number, number]>((done) => new MutationObserver((_, it) => {
      const frame = document.querySelector<HTMLIFrameElement>('iframe.open')
      if (!frame) return
      it.disconnect()
      const { e, f } = new DOMMatrix(frame.contentWindow!.getComputedStyle(frame.contentDocument!.querySelector('#stage')!).transform)
      done([innerWidth / 2 + e, innerHeight / 2 + f])
    }).observe(document.body, { subtree: true, childList: true, attributeFilter: ['class'] })))
    await page.mouse.move(...at)
    await page.mouse.down()
    const [x, y] = await first
    expect(Math.hypot(x - at[0], y - at[1])).toBeLessThan(6)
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
  await been('inside')
  await page.keyboard.up('b')
  await expect(frame.locator('#out')).toBeFocused()
  await frame.locator('#poke [value=red]').focus()
  await page.keyboard.press('Enter')
  await been('red')
  await expect(frame.locator('#said')).toHaveText('a drum with feelings.')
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
