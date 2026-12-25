/** The built site, with the headers that README.md asks for. `pnpm build` first. */
import { expect, test as base, type Locator, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { serve } from '../scripts/serve.ts'

const test = base.extend<{ said: string[] }, { url: string }>({
  url: [async ({}, use) => { const server = await serve(process.env.DIST); await use(server.url); server.close() }, { scope: 'worker' }],
  baseURL: async ({ url }, use) => use(url),
  /** Everything that went wrong, which nobody may cause. */
  said: [async ({ page }, use) => {
    const said: string[] = []
    page.on('console', (message) => { if (/error|warning/.test(message.type())) said.push(message.text()) })
    page.on('pageerror', (error) => said.push(`${error}`))
    page.on('response', (response) => { if (response.status() >= 400) said.push(`${response.status()} ${response.url()}`) })
    await use(said)
    expect(said).toEqual([])
  }, { auto: true }],
})

/** Everything that plays, in the order of the page. */
const players = ['.mark', '.eyepiece bloddie-player', '#pulse', '.germ >> nth=18', '.press bloddie-player', '.type >> nth=0', '.bat', 'footer bloddie-player']
const scrollTo = (it: Locator) => it.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }))

async function moves(page: Page, it: Locator, within = 8000) {
  const first = await it.screenshot()
  for (const end = Date.now() + within; Date.now() < end; await page.waitForTimeout(150)) if (!first.equals(await it.screenshot())) return true
  return false
}

/** By what the player says. Firefox often freezes for seconds if a canvas is copied while a worker draws to it. */
const draws = (it: Locator) => it.evaluate((element) => new Promise<number>((done) => element.addEventListener('frame', (event) => done((event as CustomEvent).detail), { once: true })))

test('every animation plays', async ({ page, browserName }) => {
  await page.goto('/')
  for (const player of players) {
    const it = page.locator(player)
    await scrollTo(it)
    if (browserName === 'firefox' && !(await it.evaluate((element) => 'css' in (element as HTMLElement).dataset))) await draws(it)
    else expect(await moves(page, it), player).toBe(true)
  }
})

test('nothing moves out of its place while the page loads and is read', async ({ page }) => {
  await page.addInitScript(() => {
    const shifts: number[] = ((window as any).shifts = [])
    if (PerformanceObserver.supportedEntryTypes.includes('layout-shift')) new PerformanceObserver((list) => shifts.push(...list.getEntries().map((it) => (it as any).value))).observe({ type: 'layout-shift', buffered: true })
  })
  await page.goto('/', { waitUntil: 'commit' })
  const places = () => page.evaluate(() => [...document.querySelectorAll('h2, section, figure, footer')].map((it) => Math.round(it.getBoundingClientRect().top + scrollY)))
  await page.locator('footer').waitFor()
  const before = await places()
  for (const player of players) { await scrollTo(page.locator(player)); await page.waitForTimeout(300) }
  expect(await places()).toEqual(before)
  expect(await page.evaluate(() => (window as any).shifts)).toEqual([])
})

test('without JavaScript there are pictures, all texts and no dead buttons', async ({ browser, url }) => {
  const page = await (await browser.newContext({ javaScriptEnabled: false })).newPage()
  await page.goto(url)
  for (const player of players) {
    const it = page.locator(player).locator('img, svg').first()
    await it.scrollIntoViewIfNeeded()
    await expect(it).toBeVisible()
  }
  for (const panel of await page.locator('[role=tabpanel]').all()) await expect(panel).toBeVisible()
  for (const button of ['#clamp', '#squash', '#rhesus', '[role=tab] >> nth=0']) await expect(page.locator(button)).toBeHidden()
  const pictures = await page.locator('bloddie-player img').count()
  expect(pictures).toBeGreaterThan(40)
  await page.context().close()
})

test('who wants less motion gets still pictures, and no player before something waits for a tap', async ({ browser, url }) => {
  const page = await (await browser.newContext({ reducedMotion: 'reduce' })).newPage()
  const loaded: string[] = []
  page.on('request', (request) => loaded.push(request.url()))
  await page.goto(url)
  for (const player of players) {
    await scrollTo(page.locator(player))
    if (player.startsWith('.type')) expect(loaded.filter((it) => /\.wasm|\.bin/.test(it))).toEqual([])
    expect(await moves(page, page.locator(player), 700), player).toBe(false)
  }
  await page.context().close()
})

test('nothing below is downloaded before it is near', async ({ page }) => {
  const loaded: string[] = []
  page.on('request', (request) => loaded.push(request.url()))
  await page.goto('/')
  expect(await moves(page, page.locator('.mark'))).toBe(true)
  expect(loaded.filter((it) => /(press|hop|germ-\w+)\.[\w-]+\.bin/.test(it))).toEqual([])
  expect(loaded.filter((it) => /\.wasm/.test(it))).toHaveLength(1)
})

test('tabs work with the keyboard', async ({ page }) => {
  await page.goto('/')
  await page.locator('#how-html-tab').focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('#how-vite-tab')).toBeFocused()
  await expect(page.locator('#how-vite')).toBeVisible()
  await expect(page.locator('#how-html')).toBeHidden()
  await page.keyboard.press('End')
  await expect(page.locator('#how-js')).toContainText('new Player')
})

test('a squashed germ grows back', async ({ page }) => {
  await page.goto('/')
  const germ = page.locator('.germ >> nth=0')
  await scrollTo(germ)
  await draws(germ)
  const frames = await germ.evaluateHandle((it: any) => { const seen: number[] = []; it.addEventListener('frame', (event: CustomEvent) => seen.push(event.detail)); return seen })
  const { x, y, width, height } = (await germ.boundingBox())!
  await page.mouse.click(x + width / 2, y + height / 2)
  await expect.poll(() => frames.evaluate((all) => all.some((frame) => frame > 220))).toBe(true)
  await expect.poll(() => frames.evaluate((all) => all.at(-1)! < 180 && all.some((frame) => frame > 290)), { timeout: 10_000 }).toBe(true)
})

test('the worker draws while the main thread is clamped', async ({ page, browserName }) => {
  await page.goto('/')
  await scrollTo(page.locator('#dish'))
  await draws(page.locator('.germ >> nth=0'))
  await page.locator('#clamp').click()
  await expect(page.locator('#clamped')).toContainText('stood still for', { timeout: 15_000 })
  const frames = Number(/drew (\d+) frames/.exec((await page.locator('#clamped').textContent())!)![1])
  // Firefox sometimes holds the worker up, too, as the page says. The others get to 120 if the machine has nothing else to do.
  if (browserName !== 'firefox') expect(frames).toBeGreaterThan(20)
})

test('rhesus negative plays backwards, and blood type O waits to be asked', async ({ page }) => {
  await page.goto('/')
  const [a, o] = [page.locator('.type >> nth=0'), page.locator('.type >> nth=3')]
  await scrollTo(o)
  await draws(a)
  // First the canvas takes over from the picture.
  await expect.poll(() => moves(page, o, 600)).toBe(false)
  await page.getByRole('button', { name: 'play type O' }).click()
  expect(await moves(page, o)).toBe(true)
  await page.locator('#rhesus').click()
  await expect(page.locator('#bank code').first()).toHaveText('autoplay loop direction="-1"')
  const order = await a.evaluate((it: any) => new Promise<number[]>((done) => { const seen: number[] = []; it.addEventListener('frame', ({ detail }: CustomEvent) => { seen.push(detail); if (seen.length === 8) done(seen) }) }))
  const steps = order.slice(1).map((frame, i) => frame - order[i]!)
  expect(steps.filter((step) => step < 0).length).toBeGreaterThan(5)
})

for (const width of [320, 360, 768, 1024, 1920]) {
  test(`${width} px are enough`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    for (const path of ['/', '/try.html']) {
      await page.goto(path)
      // WebKit complains about a worker that a visitor leaves behind while it loads.
      await draws(page.locator('bloddie-player').first())
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0)
    }
  })
}

test.describe('the page for own files', () => {
  test('plays them with the engine', async ({ page }) => {
    await page.goto('/try.html')
    await page.locator('#file').setInputFiles(new URL('../src/anim/hop.json', import.meta.url).pathname)
    await expect(page.locator('#name')).toHaveText('hop.json')
    await expect(page.locator('#info')).toHaveText('320 × 200, 3.0 s, 60 fps')
    expect(await moves(page, page.locator('#patient'))).toBe(true)
    await page.locator('#toggle').click()
    await page.waitForTimeout(400)
    expect(await moves(page, page.locator('#patient'), 700)).toBe(false)
  })
  test('says what is wrong with others', async ({ page }) => {
    await page.goto('/try.html')
    await expect(page.locator('#info')).toHaveText(/700/)
    await page.locator('#file').setInputFiles({ name: 'song.txt', mimeType: 'text/plain', buffer: Buffer.from('la la la') })
    await expect(page.locator('#said')).toContainText('no luck')
  })
})

test('the numbers on the page are those of this build', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'needs no browser')
  await page.goto('/')
  for (const data of await page.locator('data').all()) expect(await data.textContent()).toMatch(/^(css|compiled|[\d.]+ KB)$/)
  expect(readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8')).not.toContain('></data>')
})
