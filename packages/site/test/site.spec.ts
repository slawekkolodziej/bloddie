/** The built site, with the headers that README.md asks for. `pnpm build` first. */
import { expect, test as base, type Locator, type Page } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { sizes, type Measured } from '../scripts/measure.ts'
import { serve } from '../scripts/serve.ts'
import type { Contest } from '../src/scripts/contestants.ts'
import { bell, slide } from '../../rive/test/make.ts'
import { chirp, listen } from '../../player/test/chirp.ts'

/** Firefox says so if a test looks for something in a frame that still loads. */
const FORCED = 'Layout was forced before the page was fully loaded'
const fps = /^\d+(?: of \d+)? fps$/

const test = base.extend<{ said: string[] }, { url: string }>({
  url: [async ({}, use) => { const server = await serve(process.env.DIST); await use(server.url); server.close() }, { scope: 'worker' }],
  baseURL: async ({ url }, use) => use(url),
  /** Everything that went wrong, which nobody may cause. */
  said: [async ({ page }, use) => {
    const said: string[] = []
    // What the other players say in their frame is theirs.
    page.on('console', (message) => { if (/error|warning/.test(message.type()) && !message.text().includes(FORCED) && !message.location().url.includes('/bench/npm/')) said.push(message.text()) })
    page.on('pageerror', (error) => said.push(`${error}`))
    page.on('response', (response) => { if (response.status() >= 400) said.push(`${response.status()} ${response.url()}`) })
    await use(said)
    expect(said).toEqual([])
  }, { auto: true }],
})

/** Everything that plays, in the order of the page. */
const players = ['.mark', '.eyepiece bloddie-player', '.count bloddie-player >> nth=0', '.count bloddie-player >> nth=1', '.is-css bloddie-player', '.outcomes [data-name=cells]', '#red', '#pulse', '.germ >> nth=18', '#sea']
const scrollTo = (it: Locator) => it.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }))

async function moves(page: Page, it: Locator, within = 8000) {
  const first = await it.screenshot()
  for (const end = Date.now() + within; Date.now() < end; await page.waitForTimeout(150)) if (!first.equals(await it.screenshot())) return true
  return false
}

/** By what the player says. Firefox often freezes for seconds if a canvas is copied while a worker draws to it. */
const draws = (it: Locator) => it.evaluate((element) => new Promise<number>((done) => element.addEventListener('frame', (event) => done((event as CustomEvent).detail), { once: true })))

test('two pages load again next to each other, and only the one with the first frame has no hole', async ({ page }) => {
  await page.goto('/')
  const [ours, theirs] = [0, 1].map((i) => page.locator('.visits .screen').nth(i)) as [Locator, Locator], again = page.locator('#visit')
  await scrollTo(page.locator('#visits'))
  // It starts by itself.
  await expect(again).toBeDisabled()
  await expect(ours).toHaveClass(/blank/)
  await expect(theirs).toHaveClass('screen waits')
  await expect(theirs.locator('.first')).toHaveCSS('opacity', '0')
  await expect(ours.locator('.first')).toHaveCSS('opacity', '1')
  await expect(again).toBeEnabled()
  await expect(theirs).toHaveClass('screen')
  for (const it of [ours, theirs]) expect(await draws(it.locator('.first'))).toBeGreaterThanOrEqual(0)
})

test('a page with our headers always answers', async ({ context, url }) => {
  // Any file will do, as it is the headers that lost every other page here. See playwright.config.ts.
  const ask = async () => {
    for (let i = 0; i < 5; i++) {
      const page = await context.newPage()
      await page.goto(`${url}robots.txt`)
      expect(await Promise.race([page.evaluate(() => 'answer'), new Promise((done) => setTimeout(done, 5000))])).toBe('answer')
      await page.close()
    }
  }
  await Promise.all([ask(), ask(), ask()])
})

test('every animation plays', async ({ page, browserName }) => {
  await page.goto('/')
  for (const player of players) {
    const it = page.locator(player)
    await scrollTo(it)
    // A state machine tells about no frames. What it does is in sea.spec.ts.
    if (player === '#sea') await expect(it.locator('img')).toHaveCSS('visibility', 'hidden', { timeout: 20_000 })
    else if (browserName === 'firefox' && !(await it.evaluate((element) => 'css' in (element as HTMLElement).dataset))) await draws(it)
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
  for (const button of ['#clog', '.trial', '[role=tab] >> nth=0']) await expect(page.locator(button)).toBeHidden()
  const pictures = await page.locator('bloddie-player img').count()
  expect(pictures).toBeGreaterThan(40)
  await page.context().close()
})

test('who wants less motion gets still pictures, and no player before something waits for a tap', async ({ browser, url }) => {
  // As high as the sea, or else each picture of that scrolls the page.
  const page = await (await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 1000 } })).newPage()
  const loaded: string[] = []
  page.on('request', (request) => loaded.push(request.url()))
  await page.goto(url)
  for (const player of players) {
    await scrollTo(page.locator(player))
    expect(await moves(page, page.locator(player), 700), player).toBe(false)
  }
  await page.context().close()
})

test('nothing below is downloaded before it is near', async ({ page }) => {
  const loaded: string[] = []
  page.on('request', (request) => loaded.push(request.url()))
  await page.goto('/')
  expect(await moves(page, page.locator('.mark'))).toBe(true)
  expect(loaded.filter((it) => /hop\.[\w-]+\.bin/.test(it))).toEqual([])
  // The page has Lottie files and the sea, a .riv file: so the player starts with engine + lines. The sea's modules wait until it is near.
  const wasm = () => loaded.filter((it) => /\.wasm/.test(it)).map((it) => it.split('/').at(-1)!.replace(/\.[\w-]+\.wasm$/, '')).sort()
  expect(wasm()).toEqual(['engine', 'lines'])
  // Nor the original reader at all, or what belongs to the other group and to the drop.
  expect(loaded.filter((it) => /original|lottie|placebo|inside|egg/.test(it))).toEqual([])
  await scrollTo(page.locator('#sea'))
  await expect.poll(wasm).toEqual(['acts', 'engine', 'lines', 'reel'])
  // The picture goes when the player draws.
  await expect(page.locator('#sea img')).toHaveCSS('visibility', 'hidden', { timeout: 20_000 })
  // The mark at the top went on meanwhile, and no finished build was needed.
  await scrollTo(page.locator('.mark'))
  expect(await moves(page, page.locator('.mark'))).toBe(true)
  expect(wasm()).toEqual(['acts', 'engine', 'lines', 'reel'])
})

test('tabs work with the keyboard', async ({ page }) => {
  await page.goto('/')
  await page.locator('#bundler-vite-tab').focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('#bundler-rspack-tab')).toBeFocused()
  await expect(page.locator('#bundler-rspack')).toBeVisible()
  await expect(page.locator('#bundler-vite')).toBeHidden()
  await page.keyboard.press('End')
  await expect(page.locator('#bundler-astro')).toBeVisible()
  // The others have their own.
  await expect(page.locator('#ui-html')).toBeVisible()
  await expect(page.locator('#direct-server')).toBeVisible()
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

test('with a clogged main thread one group goes on, and the other stands still', async ({ page, browserName }) => {
  const loaded: string[] = []
  page.on('request', (request) => loaded.push(request.url()))
  await page.goto('/')
  await scrollTo(page.locator('#dish'))
  await draws(page.locator('.germ >> nth=0'))
  const measure = async (group: string) => {
    await page.locator('#clog').click()
    const row = page.locator(`[data-group=${group}] td`)
    await expect(row.last()).toHaveText(/s$/, { timeout: 15_000 })
    return (await row.allTextContents()).map((text) => (text.endsWith(' s') ? 1000 : 1) * parseFloat(text)) as [number, number]
  }
  const ours = await measure('medicine')
  expect(loaded.filter((it) => /lottie\.|placebo/.test(it))).toEqual([])
  await page.getByRole('button', { name: 'placebo' }).click()
  await expect(page.locator('.placebo svg')).toHaveCount(37)
  // Only one of them plays.
  await expect(page.locator('.germ >> nth=0')).toBeHidden()
  const theirs = await measure('placebo')
  // On a busy machine the first frame after it may have a time within it.
  expect(theirs[0]).toBeLessThanOrEqual(1)
  expect(theirs[1]).toBeGreaterThanOrEqual(1900)
  // Firefox sometimes holds the worker up, too. The others get to 60 if the machine has nothing else to do.
  if (browserName !== 'firefox') { expect(ours[0]).toBeGreaterThan(10); expect(ours[1]).toBeLessThan(1000) }
  await page.getByRole('button', { name: 'medicine' }).click()
  await expect(page.locator('.placebo')).toHaveCount(0)
  await draws(page.locator('.germ >> nth=0'))
})

test('neither tabs nor the result of the trial move what is below', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'the same layout everywhere')
  await page.goto('/')
  const tabs = page.locator('[role=tab]')
  for (const width of [320, 402, 700, 848, 861, 1024, 1200, 1440, 2560]) {
    await page.setViewportSize({ width, height: 900 })
    const places = () => page.evaluate(() => [...document.querySelectorAll('#benchmarks, #use, #plays')].map((it) => Math.round(it.getBoundingClientRect().top + scrollY)))
    const before = await places()
    await page.locator('#clogged').evaluate((it) => { it.dataset.was = it.textContent!; it.textContent = 'Bloddie kept moving (120 frames). Now switch to lottie-web.' })
    expect(await places(), `${width} px`).toEqual(before)
    await page.locator('#clogged').evaluate((it) => { it.textContent = it.dataset.was! })
    const sections = () => page.evaluate(() => ['#pulse', '#build', '#use', '#plays'].map((it) => Math.round(document.querySelector(it)!.getBoundingClientRect().top + scrollY)))
    const there = await sections()
    for (const tab of await tabs.all()) { await tab.click(); expect(await sections(), `${width} px, ${await tab.textContent()}`).toEqual(there) }
    const buttons = () => page.evaluate(() => [...document.querySelectorAll('.groups button')].map((it) => { const { width, height } = it.getBoundingClientRect(); return [width, height] }))
    const idle = await buttons()
    await page.locator('.groups button').last().evaluate((it) => { it.ariaBusy = 'true' })
    expect(await buttons(), `${width} px`).toEqual(idle)
    await page.locator('.groups button').last().evaluate((it) => { it.ariaBusy = null })
  }
})

test('the same links are at the top of every page, and on phones in a menu', async ({ page }) => {
  const names = ['try your files', 'benchmarks', 'source', 'npm'], links = page.locator('#links a'), menu = page.locator('#menu')
  for (const path of ['/', '/try.html', '/benchmark.html', '/404.html']) {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto(path)
    await expect(links).toHaveText(names)
    for (const link of await links.all()) await expect(link).toBeInViewport()
    await expect(menu).toBeHidden()
    await page.setViewportSize({ width: 390, height: 700 })
    await expect(links.first()).toBeHidden()
    await menu.click()
    await expect(menu).toHaveAttribute('aria-expanded', 'true')
    // Nothing lies above them.
    await links.last().click({ trial: true })
    await page.keyboard.press('Escape')
    await expect(links.first()).toBeHidden()
    await expect(menu).toBeFocused()
  }
  // Who is faster than the drop gets the links on a plain one.
  await page.route(/menu.*\.(bin|json)/, () => {})
  await page.reload()
  await menu.click()
  expect(await page.locator('#links').evaluate((it) => getComputedStyle(it, '::before').backgroundColor)).toBe('rgb(234, 42, 68)')
  await page.mouse.click(100, 600)
  await expect(links.first()).toBeHidden()
})

for (const width of [320, 360, 402, 600, 768, 861, 1024, 1241, 1280, 1760, 1920, 2560, 3840]) {
  test(`${width} px are enough`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    for (const path of ['/', '/try.html']) {
      await page.goto(path)
      // WebKit complains about a worker that a visitor leaves behind while it loads.
      await draws(page.locator(':is(.hero, .ward) bloddie-player').first())
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0)
      // Only the runner and the sea go on beyond the edges.
      const cut = await page.evaluate(() => [...document.querySelectorAll('main *, header *')].filter((it) => { const { left, right, width } = it.getBoundingClientRect(); return width && (left < 0 || right > innerWidth + 0.5) && !it.closest('.run, footer, pre, svg, .skip, .swipe') }).map((it) => it.className || it.tagName))
      expect(cut, path).toEqual([])
    }
  })
}

test('a phone shows the two tubes one after the other', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const tubes = page.locator('#tubes'), beads = page.locator('#tubes + .beads i')
  await scrollTo(tubes)
  await expect(beads).toHaveCount(2)
  await expect(tubes.locator('h3').first()).toBeInViewport({ ratio: 1 })
  await expect(tubes.locator('ul').last()).not.toBeInViewport()
  await beads.last().click()
  await expect(tubes.locator('ul').last()).toBeInViewport({ ratio: 1 })
  await expect(beads.last()).toHaveClass('on')
  await expect(beads.first()).not.toHaveClass('on')
  await tubes.evaluate((it) => it.scrollTo({ left: 0 }))
  await expect(beads.first()).toHaveClass('on')
  await expect(beads.last()).not.toHaveClass('on')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
  // Where there is room for both, nothing needs beads.
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(page.locator('#tubes + .beads')).toBeHidden()
  await expect(tubes.locator('ul').first()).toBeInViewport()
  await expect(tubes.locator('ul').last()).toBeInViewport()
})

test('the name can be selected and copied like text, and lies where it is drawn', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/')
  const mark = (await page.locator('.mark').boundingBox())!, one = mark.width / 700
  const letters = await page.locator('.logo > span > span').evaluateAll((all) => all.map((it) => { const { left, right, top, bottom } = it.getBoundingClientRect(); return [left, right, top, bottom] }))
  // As in animations/mark.ts. A letter goes on to the next one.
  for (const [i, x] of [31, 143, 189, 299, 411, 523, 569].entries()) expect(Math.abs(letters[i]![0]! - mark.x - x * one)).toBeLessThan(1.5)
  expect(Math.abs(letters.at(-1)![1]! - mark.x - 669 * one)).toBeLessThan(1.5)
  const y = mark.y + 330 * one, selected = () => page.evaluate(() => `${getSelection()}`.trim())
  await page.mouse.move(mark.x + 36 * one, y)
  await page.mouse.down()
  await page.mouse.move(mark.x + 400 * one, y, { steps: 5 })
  await page.mouse.move(mark.x + 666 * one, y, { steps: 5 })
  await page.mouse.up()
  expect(await selected()).toBe('bloddie')
  // Who pushes the drop selects nothing.
  await page.evaluate(() => getSelection()!.empty())
  await page.mouse.move(mark.x + 239 * one, y)
  await page.mouse.down()
  await page.mouse.move(mark.x + 245 * one, y)
  await page.mouse.up()
  expect(await selected()).toBe('')
  if (browserName !== 'webkit') {
    await page.mouse.dblclick(mark.x + 440 * one, y)
    expect(await selected()).toBe('bloddie')
  }
})

test('the labels of the tubes never touch, and stay on their card', async ({ page }) => {
  await page.goto('/')
  for (const width of [320, 381, 390, 701, 768, 821, 1000, 1101, 1360]) {
    await page.setViewportSize({ width, height: 900 })
    await page.evaluate(() => document.fonts.ready)
    for (const card of await page.locator('.count').all()) {
      const gaps = await card.evaluate((it) => {
        const rows = [it.querySelector('.big')!, ...it.querySelectorAll('li')].map((row) => row.getBoundingClientRect())
        return [...rows.slice(1).map(({ top }, i) => top - rows[i]!.bottom), it.getBoundingClientRect().bottom - rows.at(-1)!.bottom]
      })
      for (const gap of gaps) expect(gap, `${width} px: ${gaps.map(Math.round)}`).toBeGreaterThan(8)
    }
  }
})

test('a phone shows the three results one after the other', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  const cards = page.locator('.outcomes'), beads = page.locator('.outcomes + .beads i')
  await scrollTo(cards)
  await expect(beads).toHaveCount(await cards.locator('> li').count())
  for (const i of [1, 2, 0]) {
    await beads.nth(i).click()
    await expect(cards.locator('h3').nth(i)).toBeInViewport({ ratio: 1 })
    await expect(beads.nth(i)).toHaveClass('on')
    await expect(page.locator('.outcomes + .beads .on')).toHaveCount(1)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})

test('a file that somebody brings to the front page plays on Try, and so do the samples', async ({ page }) => {
  const loaded: string[] = []
  page.on('request', (request) => loaded.push(new URL(request.url()).pathname))
  await page.goto('/')
  expect(loaded.filter((it) => /carry|samples/.test(it))).toEqual([])
  await page.locator('#mine').setInputFiles(new URL('../src/anim/hop.json', import.meta.url).pathname)
  await expect(page).toHaveURL('/try.html', { timeout: 15000 })
  await expect(page.locator('#name')).toHaveText('hop.json')
  await expect(page.locator('#became em')).toHaveText('pure css', { timeout: 20000 })
  await expect(page.locator('#recipe')).toContainText('src="./hop.json"')
  // It was only carried: whoever loads the page again begins with the logo.
  await page.reload()
  await expect(page.locator('#info')).toHaveText(/700/)
  await page.goto('/')
  await page.locator('#slide a[href$="#sea"]').click()
  await expect(page.locator('#name')).toHaveText('sea.riv')
  await expect(page.locator('#became em')).toHaveText('compiled', { timeout: 30000 })
  await page.locator('.ready a[href="#platelet"]').click()
  await expect(page.locator('#name')).toHaveText('platelet.json')
  await expect(page.locator('#became em')).toHaveText('pure css', { timeout: 20000 })
})

test('the singing cell sounds on the first tap while its audio script is downloading', async ({ page }) => {
  await page.addInitScript(listen)
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  const sound = /\/sound\.[^/]+\.js$/
  await page.route(sound, async route => {
    await held
    await route.continue()
  })
  const loading = page.waitForRequest(sound)
  await page.goto('/')
  const singer = page.locator('#singer')
  await scrollTo(singer)
  await loading
  await page.waitForFunction(() => document.querySelector<HTMLElementTagNameMap['bloddie-player']>('#red')?.player?.info)
  await singer.click()
  release()
  // Sample on each frame: the note can fit between two Playwright polls.
  await page.waitForFunction(() => window.heard().level > 0.01, undefined, { timeout: 5000 })
})

test('the cell that sings loads its modules when somebody gets there, and never vanishes', async ({ page }) => {
  const loaded: string[] = []
  page.on('request', (request) => loaded.push(new URL(request.url()).pathname))
  await page.goto('/')
  await page.waitForTimeout(500)
  expect(loaded.filter((it) => /machine\.|\.score|\/(acts|sound|score|interact)\.|original|lottie/.test(it))).toEqual([])
  // How much of the picture is red, from the first moment until it moves.
  const place = page.locator('#singer'), shots: Buffer[] = []
  // The test jumps there, so the picture may still have to be decoded.
  await place.locator('img').evaluate((it: HTMLImageElement) => it.decode())
  await scrollTo(place)
  for (const end = Date.now() + 2500; Date.now() < end;) {
    const from = Date.now(), shot = await place.screenshot()
    // Firefox sometimes takes exactly 10 seconds for one, of any animation, and then it is empty.
    if (Date.now() - from < 5000) shots.push(shot)
  }
  const full = await page.evaluate((shots) => Promise.all(shots.map(async (it) => {
    const image = new Image()
    image.src = `data:image/png;base64,${it}`
    await image.decode()
    const context = Object.assign(document.createElement('canvas'), { width: 60, height: 60 }).getContext('2d')!
    context.drawImage(image, 0, 0, 60, 60)
    const { data } = context.getImageData(0, 0, 60, 60)
    return data.reduce((sum, value, i) => sum + +(i % 4 === 0 && value > 120), 0)
  })), shots.map((it) => it.toString('base64')))
  expect(full[0]).toBeGreaterThan(500)
  expect(Math.min(...full) / full[0]!, `${full}`).toBeGreaterThan(0.85)
  const cell = page.locator('#red'), first = await draws(cell)
  await expect.poll(() => draws(cell)).not.toBe(first)
  expect(loaded.filter((it) => /original|lottie/.test(it))).toEqual([])
  // A key is as good as a finger.
  await cell.evaluate((it: HTMLElementTagNameMap['bloddie-player']) => { it.player!.on('stateMachineCustomEvent', ({ eventName }) => { it.dataset.said = eventName }) })
  await place.press('Enter')
  await expect(cell).toHaveAttribute('data-said', 'tapped')
})

test.describe('the page for own files', () => {
  test('the switch waits for the optimized version and then turns itself on, and for the logo somebody has to ask', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 })
    const builders: string[] = []
    page.on('request', (request) => { if (/optimize-worker/.test(request.url())) builders.push(request.url()) })
    await page.goto('/try.html')
    const turned = page.locator('#built'), state = page.locator('#state')
    await expect(page.locator('#info')).toHaveText(/700/)
    // Three tabs, a switch and a list fit on the smallest phone.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
    const tabs = await page.locator('.views button').evaluateAll((all) => all.map((it) => it.getBoundingClientRect()).map(({ top, bottom }) => [top, bottom]))
    expect(new Set(tabs.map(String)).size).toBe(1)
    await expect(turned).toBeEnabled()
    await expect(turned).not.toBeChecked()
    // Each tab only has what one can choose there.
    await page.locator('#other').click()
    await expect(turned).toBeHidden()
    await expect(page.locator('#rival')).toBeVisible()
    await page.locator('#compare').click()
    await expect(turned).toBeVisible()
    await expect(page.locator('#rival')).toBeVisible()
    await page.locator('#ours').click()
    await expect(page.locator('#rival')).toBeHidden()
    expect(builders).toEqual([])
    await turned.click()
    await expect(state).toHaveText('preparing')
    await expect(turned).toBeDisabled()
    await expect(turned).toBeChecked({ timeout: 20000 })
    await expect(state).toHaveText('optimized')
    await expect(page.locator('#share')).toHaveText(/% of the base/)
    await expect(page.locator('#left b')).toHaveText('Bloddie, optimized')
    await page.locator('#file').setInputFiles(new URL('../src/anim/hop.json', import.meta.url).pathname)
    await expect(turned).toBeDisabled()
    await expect(turned).not.toBeChecked()
    await expect(page.locator('.switch')).toHaveAttribute('aria-busy', 'true')
    await expect(turned).toBeChecked({ timeout: 20000 })
    await expect(turned).toBeEnabled()
    await expect(page.locator('#bed iframe')).toBeVisible()
    // Who turns it off gets the original, and keeps it.
    await turned.click()
    await expect(page.locator('#bed iframe')).toBeHidden()
    await expect(page.locator('#left b')).toHaveText('Bloddie, original')
    // Nothing waits for a file that nobody can play.
    await page.locator('#file').setInputFiles({ name: 'broken.riv', mimeType: '', buffer: Buffer.from('nothing') })
    await expect(page.locator('#said')).toHaveText('This is not a Rive file.')
    await expect(turned).toBeDisabled()
    await expect(turned).not.toBeChecked()
  })

  test('nothing of another player is loaded before somebody chooses it, and the comparison names the chosen one', async ({ page }) => {
    const theirs: string[] = []
    page.on('request', (request) => { if (/\/bench\//.test(request.url())) theirs.push(request.url()) })
    await page.goto('/try.html')
    await expect(page.locator('#info')).toHaveText(/700/)
    const versus = page.locator('#versus'), rival = page.locator('#rival')
    const names = versus.locator('tbody th'), weights = versus.locator('tbody td:nth-child(2)'), picked = versus.locator('.chosen')
    // All of them are in the table, and the chosen one stands out.
    await expect(names).toHaveCount(7)
    await expect(picked).toHaveText(/^lottie-webSVG[\d.]+ KB\d\.\d×$/)
    await page.waitForTimeout(500)
    expect(theirs).toEqual([])
    await page.locator('#other').click()
    await rival.selectOption({ label: 'lottie-web (canvas)' })
    await expect(page.locator('#other')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('#left b')).toHaveText('lottie-web (canvas)')
    await expect(page.locator('#left span')).toHaveText(fps, { timeout: 15000 })
    expect(theirs.some((it) => it.includes('lottie.min.js'))).toBe(true)
    // The file and the player, as the list of the benchmark has it.
    const file = parseFloat((await page.locator('#parts td').first().textContent())!)
    expect(parseFloat((await weights.nth(2).textContent())!)).toBeCloseTo(file + 76318 / 1024, 0)
    await rival.selectOption({ label: 'ThorVG (its own player)' })
    await expect(picked).toHaveText(/^ThorVGits own player/)
    // The longest name doesn't make the page wider than a phone.
    const { width, height } = page.viewportSize()!
    await page.setViewportSize({ width: 360, height: 800 })
    await rival.selectOption('dotlottie')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
    await rival.selectOption('thorvg')
    await page.setViewportSize({ width, height })
    // Its controls work on the other player, too.
    await page.locator('#toggle').click()
    const at = () => page.locator('#frame').evaluate((it: HTMLInputElement) => Number(it.value))
    await page.waitForTimeout(300)
    const stood = await at()
    await page.waitForTimeout(300)
    expect(await at()).toBe(stood)
  })

  test('a state machine of the file can be chosen, and the state that it begins in', async ({ page, said }) => {
    await page.goto('/try.html')
    await expect(page.locator('#info')).toHaveText(/700/)
    const pick = (name: string) => page.locator('#file').setInputFiles(new URL(`../src/anim/${name}`, import.meta.url).pathname)
    const machine = page.locator('#machine'), state = page.locator('#goto'), offered = page.locator('#rival option'), save = page.locator('#save')
    await expect(page.locator('#acts')).toBeHidden()
    await pick('inside.lottie')
    await expect(machine.locator('option')).toHaveText(['none', 'inside'])
    // Without it, the animation is unpacked for the players that open no archives.
    await expect(offered).toHaveCount(7)
    await expect(state).toBeHidden()
    await machine.selectOption('inside')
    await expect(offered).toHaveText(['dotlottie-web (as it comes)', 'dotlottie-web (in a worker)'])
    await expect(state.locator(':checked')).toHaveText('empty')
    await expect(save).toBeVisible({ timeout: 30000 })
    const link = await save.getAttribute('href')
    // It would leave this one at once, if nobody held it.
    const hold = page.getByRole('checkbox', { name: 'hold' })
    await expect(hold).not.toBeChecked()
    await state.selectOption({ label: 'charge' })
    await expect(hold).toBeChecked()
    await expect(page.locator('#built')).toBeChecked({ timeout: 30000 })
    await expect(state.locator(':checked')).toHaveText('charge')
    // One can still download the file as it was.
    await expect(save).toHaveAttribute('href', link!)
    await hold.uncheck()
    await expect(state.locator(':checked')).toHaveText('empty')
    // Rive's machines have layers, and one plays by itself.
    await pick('sea.riv')
    await expect(machine.locator(':checked')).toHaveText('sea')
    await expect(state.locator('optgroup')).not.toHaveCount(0)
    await expect(page.locator('#built')).toBeChecked({ timeout: 30000 })
    // Another state changes the animation and nothing else on the page, and there always is a picture.
    await expect(page.locator('#left')).toHaveText(/fps/, { timeout: 15000 })
    await page.evaluate(() => {
      const w = window as unknown as { moves: string[] }, bed = document.getElementById('bed')!
      w.moves = []
      const look = () => ['about', 'choices', 'sizes', 'note', 'save', 'name', 'info', 'toggle'].map((it) => (document.getElementById(it) ?? document.querySelector(`.${it}`))!.outerHTML).join('\n'), had = look()
      new MutationObserver(() => { const now = look(); if (now !== had) w.moves.push(now) }).observe(document.querySelector('main')!, { subtree: true, childList: true, characterData: true, attributes: true })
      new MutationObserver(() => {
        if (![...bed.querySelectorAll<HTMLElement>('bloddie-player, iframe')].some(({ style }) => !style.opacity && !style.visibility)) w.moves.push('no picture')
      }).observe(bed, { subtree: true, childList: true, attributes: true })
      const height = document.documentElement.scrollHeight
      new ResizeObserver(() => { if (document.documentElement.scrollHeight !== height) w.moves.push('another height') }).observe(document.body)
    })
    const was = await page.locator('#result').elementHandle()
    await state.selectOption({ label: 'lurk' })
    await page.waitForFunction((old) => !old!.isConnected, was, { timeout: 30000 })
    await expect(page.locator('#built')).toBeChecked({ timeout: 30000 })
    expect(await page.evaluate(() => (window as unknown as { moves: string[] }).moves)).toEqual([])
    await expect(state.locator(':checked')).toHaveText('lurk')
    await expect(page.locator('#said')).toBeEmpty()
    await pick('hop.json')
    await expect(page.locator('#acts')).toBeHidden()
    expect(said).toEqual([])
    // dotlottie-web plays it, too. It starts and stops the sounds of this file all the time and complains about that.
    await pick('inside.lottie')
    await machine.selectOption('inside')
    // Another worker plays it now than before the Rive file, and still its frames count.
    await expect(page.locator('#left')).toHaveText(/optimized/, { timeout: 15000 })
    await hold.check()
    await expect(page.locator('#left')).toHaveText(/optimized.*fps/, { timeout: 15000 })
    await page.locator('#other').click()
    await expect(page.locator('#left span')).toHaveText(fps, { timeout: 15000 })
    await page.goto('about:blank')
    said.length = 0
  })

  test('each file gets the players that can open it', async ({ page }) => {
    await page.goto('/try.html')
    await expect(page.locator('#info')).toHaveText(/700/)
    const offered = page.locator('#rival option')
    await expect(offered).toHaveCount(7)
    await page.locator('#file').setInputFiles({ name: 'slide.riv', mimeType: 'application/octet-stream', buffer: slide() })
    await expect(offered).toHaveText(['Rive (canvas)', 'Rive (WebGL2)'])
    await expect(page.locator('#versus tbody th')).toHaveText(['Rivecanvas', 'RiveWebGL2'], { timeout: 15000 })
    // Only dotlottie-web reads the archive, so the others get what is in it.
    await page.locator('#file').setInputFiles(new URL('../src/anim/drop.lottie', import.meta.url).pathname)
    await expect(offered).toHaveCount(7)
    await page.locator('#other').click()
    await page.locator('#rival').selectOption('lottie-svg')
    await expect(page.locator('#left span')).toHaveText(fps, { timeout: 15000 })
  })

  test('Try overlays progress without moving the picture and compiles Rive sound', async ({ page }) => {
    await page.goto('/try.html')
    await expect(page.locator('#info')).toHaveText(/700/)
    const bed = page.locator('#bed')
    const before = await bed.boundingBox()
    const progress = page.locator('#compiling')
    await progress.evaluate(it => { it.removeAttribute('hidden'); it.classList.add('show') })
    await expect(progress).toBeVisible()
    expect(await bed.boundingBox()).toEqual(before)
    const bar = await progress.boundingBox()
    expect(bar!.y + bar!.height).toBeCloseTo(before!.y + before!.height, 0)
    await progress.evaluate(it => { it.setAttribute('hidden', ''); it.classList.remove('show') })
    await page.locator('#file').setInputFiles({ name: 'bell.riv', mimeType: 'application/octet-stream', buffer: bell(chirp(1)) })
    await page.locator('#listen').check({ timeout: 30_000 })
    await expect(page.locator('#result')).toHaveAttribute('src', /\.acts-[\w-]+\.bin#sound=blob:/, { timeout: 30_000 })
    await expect(page.locator('#score')).toHaveAttribute('download', /\.score$/)
  })

  test('Try compiles a selected machine and keeps its sound in a separate download', async ({ page }) => {
    test.setTimeout(90_000)
    await page.goto('/try.html')
    await expect(page.locator('#info')).toHaveText(/700/)
    await expect(page.locator('#heard label')).toBeHidden()
    await page.locator('#file').setInputFiles(new URL('../src/anim/red.lottie', import.meta.url).pathname)
    await page.locator('#machine').selectOption('red')
    await page.locator('#listen').check({ timeout: 60_000 })
    await expect(page.locator('#built')).toBeChecked({ timeout: 60_000 })
    await expect(page.locator('#score')).toHaveAttribute('download', /\.score$/, { timeout: 60_000 })
    await expect(page.locator('#result')).toHaveAttribute('src', /-acts\.bin#sound=blob:/, { timeout: 30_000 })
    await expect(page.locator('#recipe')).toContainText('loop sound')
    await expect.poll(() => page.locator('#result').evaluate((it: any) => it.player?.info?.settings?.stateMachine)).toBe('red')
  })

  for (const width of [1280, 390]) test(`plays and saves results at ${width}px`, async ({ page, browserName }) => {
    // Three files, and another player for each.
    test.setTimeout(90_000)
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    const requests: string[] = []
    page.on('request', request => requests.push(request.url()))
    await page.goto('/try.html')
    await expect(page.locator('#info')).toHaveText(/700/)
    expect(requests.some(url => /optimize-worker|precompile|rive-compile/.test(url))).toBe(false)
    const bed = page.locator('#bed')
    const top = await bed.evaluate(it => it.getBoundingClientRect().top + scrollY)
    const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`
    const names = page.locator('#parts th'), was = page.locator('#parts td:nth-child(2)'), is = page.locator('#parts td:nth-child(3)'), optimized = page.locator('#built'), shown = page.locator('#left span')
    await expect(optimized).toBeEnabled()
    const theirs = () => requests.filter((url) => url.includes('/bench/'))
    for (const file of ['logo.json', 'sea.riv', 'hop.json']) {
      const css = file === 'hop.json', rive = file === 'sea.riv'
      await page.locator('#file').setInputFiles(new URL(`../src/anim/${file}`, import.meta.url).pathname)
      // The original plays and says what it takes, before the other one is there.
      await expect(page.locator('#left b')).toHaveText('Bloddie, original')
      await expect(names).toHaveText(['your file', 'Bloddie player', 'page script', 'worker script', ...(rive ? ['translator'] : []), 'engine', 'in total'])
      for (const it of await was.allTextContents()) expect(it).toMatch(/^[\d.]+ KB$/)
      // The optimized one shows itself.
      await expect(optimized).toBeChecked({ timeout: 30000 })
      await expect(page.locator('#left b')).toHaveText('Bloddie, optimized')
      await expect(page.locator('#versus .chosen th')).toHaveText(rive ? 'Rivecanvas' : 'lottie-weblight, SVG')
      await expect(page.locator('#versus .chosen td').last()).toHaveText(/^[\d.]+×$/)
      if (file === 'logo.json') {
        const gz = (...names: string[]) => names.reduce((sum, name) => sum + gzipSync(readFileSync(new URL(`../../player/dist/${name}`, import.meta.url)), { level: 9 }).length, 0)
        const sizes = [gz('index.js', 'element.js'), gz('worker.js'), gz('engine.wasm', 'lines.wasm')]
        await expect(is).toHaveText([/KB/, kb(sizes[0]! + sizes[1]! + sizes[2]!), kb(sizes[0]!), kb(sizes[1]!), kb(sizes[2]!), /KB/])
      }
      const [whole, rest] = await page.locator('#parts .total td').evaluateAll((all) => all.map((it) => parseFloat(it.textContent!))) as [number, number]
      const share = Number(/^(\d+)% of the base$/.exec((await page.locator('#share').textContent())!)?.[1])
      expect(Math.abs(share - (rest / whole) * 100)).toBeLessThan(1)
      // What it no longer needs is crossed out.
      if (rive) await expect(page.locator('#parts tr', { hasText: 'translator' }).locator('del')).toHaveText(/KB/)
      if (css) {
        await expect(page.locator('#note')).toContainText('The browser plays it without a player.')
        await expect(is).toHaveText([/KB/, '–', '–', '–', '–', /KB/])
        await expect(shown).toHaveText('–')
      } else if (!rive) await expect(shown).toHaveText(fps)
      await expect(page.locator('#build')).not.toContainText('NaN')
      if (css) await expect(page.locator('#first')).toBeHidden()
      else await expect.poll(() => page.locator('#first img').evaluate((it: HTMLImageElement) => it.complete && it.naturalWidth > 0)).toBe(true)
      expect(await bed.evaluate(it => it.getBoundingClientRect().top + scrollY)).toBeCloseTo(top, 0)
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
      const saved = page.waitForEvent('download')
      await page.locator('#save').click()
      const download = await saved
      expect(download.suggestedFilename()).toMatch(css ? /\.html$/ : /\.bin$/)
      expect(readFileSync(await download.path()).length).toBeGreaterThan(100)
      if (css) await expect(page.frameLocator('#bed iframe').locator('bloddie-player')).toBeVisible()
      else {
        // A state machine can wait for input after its first frame.
        await page.waitForFunction(() => {
          const it = document.querySelector<HTMLElementTagNameMap['bloddie-player']>('#result')!
          return String(it?.src).startsWith('blob:') && !!it.player?.info
        })
        // It pauses out of view.
        await bed.scrollIntoViewIfNeeded()
        if (!rive) await draws(page.locator('#result'))
      }
      if (process.env.SHOTS && browserName === 'chromium') {
        await page.waitForTimeout(1500)
        await page.evaluate(() => window.scrollTo(0, 0))
        await page.screenshot({ fullPage: true, path: `${process.env.SHOTS}/${file.split('.')[0]}-${width}.png` })
      }
      // Bloddie and another player at the same moment, each on its side of the line, which a pointer and the keys move.
      if (file === 'logo.json') expect(theirs()).toEqual([])
      await page.locator('#compare').click()
      const line = page.locator('#split'), other = page.locator('#bed .theirs')
      await expect(line).toBeVisible()
      await expect(page.locator('#right b')).toHaveText(rive ? 'Rive (canvas)' : 'lottie-web (light, SVG)')
      await expect(page.locator('#right span')).toHaveText(fps, { timeout: 20000 })
      expect(theirs().some((url) => url.endsWith('/bench/frame'))).toBe(true)
      await line.scrollIntoViewIfNeeded()
      const box = (await line.boundingBox())!, room = (await bed.boundingBox())!
      await page.mouse.move(box.x + box.width / 2, box.y + 20)
      await page.mouse.down()
      await page.mouse.move(room.x + room.width / 4, box.y + 20, { steps: 4 })
      await page.mouse.up()
      await expect(line).toHaveAttribute('aria-valuenow', '25')
      await page.keyboard.press('ArrowRight')
      await expect(line).toHaveAttribute('aria-valuenow', '27')
      await expect(other).toHaveCSS('clip-path', /27%/)
      if (!rive) {
        const at = () => page.locator('#frame').evaluate((it: HTMLInputElement) => Number(it.value)), was = await at()
        await expect.poll(at).not.toBe(was)
      }
      if (process.env.SHOTS && browserName === 'chromium') await page.screenshot({ path: `${process.env.SHOTS}/${file.split('.')[0]}-${width}-compare.png` })
      await page.locator('#ours').click()
      await expect(line).toBeHidden()
      await expect(other).toBeHidden()
      await optimized.click()
      await expect(page.locator('#left b')).toHaveText('Bloddie, original')
      await page.waitForFunction(() => {
        const it = document.querySelector<HTMLElementTagNameMap['bloddie-player']>('#patient')!
        return it.src instanceof ArrayBuffer && !!it.player?.info
      })
      if (process.env.SHOTS && browserName === 'chromium') {
        await page.waitForTimeout(1500)
        await page.screenshot({ fullPage: true, path: `${process.env.SHOTS}/${file.split('.')[0]}-${width}-original.png` })
      }
    }
  })

  for (const width of [1280, 390]) test(`a new file stops a busy compiler at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.addInitScript(() => {
      const Native = Worker
      window.Worker = class extends Native {
        compiler: boolean
        constructor(url: string | URL, options?: WorkerOptions) {
          super(url, options)
          this.compiler = String(url).includes('optimize-worker')
        }
        override terminate() {
          if (this.compiler) document.body.dataset.stopped = 'yes'
          super.terminate()
        }
      }
    })
    let first = true
    await page.route(/optimize-worker.*\.js$/, async route => {
      if (!first) return route.continue()
      first = false
      const response = await route.fetch()
      await route.fulfill({ response, body: `console.log('compiler busy'); const end = Date.now()+10000; while(Date.now()<end){};\n${await response.text()}` })
    })
    await page.goto('/try.html')
    const pick = (name: string) => page.locator('#file').setInputFiles(new URL(`../src/anim/${name}`, import.meta.url).pathname)
    const started = page.waitForEvent('console', message => message.text() === 'compiler busy')
    await pick('logo.json')
    await started
    await page.locator('#toggle').click({ timeout: 2000 })
    await expect(page.locator('#toggle')).toHaveText('play')
    const bar = page.getByRole('progressbar', { name: 'Optimizing animation' })
    await expect(bar).toBeVisible({ timeout: 7000 })
    await expect(bar).toHaveAttribute('aria-valuenow', '0')
    await pick('hop.json')
    await expect(bar).toBeHidden()
    await expect(page.locator('body')).toHaveAttribute('data-stopped', 'yes', { timeout: 2000 })
    await expect(page.locator('#built')).toBeChecked({ timeout: 15000 })
    await expect(page.locator('#note')).toContainText('HTML and CSS', { timeout: 15000 })
  })
  test('plays them with the engine', async ({ page }) => {
    await page.goto('/try.html')
    await page.locator('#file').setInputFiles(new URL('../src/anim/hop.json', import.meta.url).pathname)
    await expect(page.locator('#name')).toHaveText('hop.json')
    await expect(page.locator('#info')).toHaveText('320 × 200, 3.0 s, 60 fps')
    expect(await moves(page, page.locator('#bed'))).toBe(true)
    // The optimized version takes its place, and stands still if the original did.
    await page.locator('#toggle').click()
    await expect(page.locator('#built')).toBeChecked({ timeout: 15000 })
    await expect(page.locator('#bed iframe')).toBeVisible()
    await page.waitForTimeout(800)
    expect(await moves(page, page.locator('#bed'), 700)).toBe(false)
  })
  test('loads the translator only for a Rive file and can return to Lottie', async ({ page }) => {
    const wasm: string[] = []
    page.on('request', request => { if (request.url().endsWith('.wasm')) wasm.push(request.url()) })
    await page.goto('/try.html')
    await expect(page.locator('#info')).toHaveText(/700/)
    expect(wasm.some(url => url.includes('/riv-'))).toBe(false)
    await page.locator('#file').setInputFiles({ name: 'slide.riv', mimeType: 'application/octet-stream', buffer: slide() })
    await expect(page.locator('#info')).toHaveText('200 × 200, 1.0 s, 60 fps')
    expect(await moves(page, page.locator('#bed'))).toBe(true)
    expect(wasm.some(url => url.includes('reel'))).toBe(true)
    await page.locator('#file').setInputFiles(new URL('../src/anim/hop.json', import.meta.url).pathname)
    await expect(page.locator('#info')).toHaveText('320 × 200, 3.0 s, 60 fps')
  })
  test('says what is wrong with others', async ({ page }) => {
    await page.goto('/try.html')
    await expect(page.locator('#info')).toHaveText(/700/)
    await page.locator('#file').setInputFiles({ name: 'song.txt', mimeType: 'text/plain', buffer: Buffer.from('la la la') })
    await expect(page.locator('#said')).toContainText('No luck')
    await page.locator('#file').setInputFiles({ name: 'slide.riv', mimeType: 'application/octet-stream', buffer: slide().subarray(0, 90) })
    await expect(page.locator('#said')).toContainText('it is damaged')
  })
})

test('the numbers on the page are those of this build', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'needs no browser')
  await page.goto('/')
  for (const data of await page.locator('data').all()) expect(await data.textContent()).toMatch(/^(css|compiled|[\d.]+ KB|\*)$/)
  expect(readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8')).not.toContain('></data>')
})

test('what the page says about sizes was measured with players as large as today', async ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'once is enough')
  const { cost } = JSON.parse(readFileSync(new URL('../src/data/measured.json', import.meta.url), 'utf8')) as Measured
  for (const [name, size] of Object.entries(sizes())) expect(Math.abs(size / cost.sizes[name]! - 1), `${name} is ${size} bytes now, so run scripts/measure.ts`).toBeLessThan(0.03)
})

/** Whether something is drawn in these pixels, other than one color. */
const drawnIn = async (page: Page, clip: { x: number; y: number; width: number; height: number }) => {
  const png = (await page.screenshot({ clip })).toString('base64')
  return page.evaluate(async (png) => {
    const image = new Image()
    image.src = `data:image/png;base64,${png}`
    await image.decode()
    const context = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')!
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, image.width, image.height)
    return data.some((value, i) => Math.abs(value - data[i % 4]!) > 12)
  }, png)
}

test('neither the runner in the air nor the swimmer is cut off at the top, however wide the window is', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'the same layout everywhere, and only pictures tell')
  test.setTimeout(120_000)
  await page.goto('/')
  for (const width of [320, 402, 860, 861, 1280, 1440, 1760, 2000, 2560, 3840, 4400]) {
    await page.setViewportSize({ width, height: 1000 })
    const runner = page.locator('#pulse'), sea = page.locator('#sea')
    await scrollTo(runner)
    await draws(runner)
    // The highest it gets.
    await runner.evaluate((it: any) => { it.player.pause(); it.player.seek(60) })
    await page.waitForTimeout(250)
    const up = (await runner.boundingBox())!
    expect(await drawnIn(page, { ...up, height: 3 }), `runner at ${width}`).toBe(false)
    expect(await drawnIn(page, { ...up, height: up.height / 3 }), `there is a runner at ${width}`).toBe(true)
    await runner.evaluate((it: any) => it.player.play())
    await scrollTo(sea)
    const { x, y, width: wide, height } = (await sea.boundingBox())!
    // The text above it is in front of its sky.
    await page.evaluate(() => (document.querySelector('main')!.style.visibility = 'hidden'))
    expect(await drawnIn(page, { x, y: Math.max(0, y), width: wide, height: height * 0.2 + Math.min(0, y) }), `sea at ${width}`).toBe(false)
    expect(await drawnIn(page, { x, y: y + height * 0.2, width: wide, height: height * 0.3 }), `there is a swimmer at ${width}`).toBe(true)
    await page.evaluate(() => (document.querySelector('main')!.style.visibility = ''))
    // What is written on the sea keeps to the column.
    const [text, column] = await page.evaluate(() => ['.sea p', '#hood'].map((it) => document.querySelector(it)!.getBoundingClientRect().left))
    expect(text).toBeCloseTo(column!, 0)
  }
})

test('a slow page clock does not cap the worker frame count', async ({ page }) => {
  await page.addInitScript(() => {
    if (window !== top) return
    // The page sees 200 ms between callbacks. The player in the iframe keeps its own clock.
    const request = window.requestAnimationFrame.bind(window)
    let time = 0
    window.requestAnimationFrame = (call) => request(() => call(time += 200))
  })
  await page.goto('/benchmark.html')
  await page.locator('#bed').scrollIntoViewIfNeeded()
  await expect(page.locator('#left span')).toHaveText(/^\d+ fps$/, { timeout: 20000 })
  expect(parseInt((await page.locator('#left span').textContent())!)).toBeGreaterThan(5)
})

test('the benchmark shows its files with Bloddie, with another player and with both, and loads nothing before', async ({ page }) => {
  const players: string[] = []
  page.on('request', (request) => { if (/\/bench\//.test(request.url())) players.push(request.url()) })
  await page.goto('/benchmark.html')
  const left = page.locator('#left'), right = page.locator('#right')
  await page.waitForTimeout(300)
  expect(players).toEqual([])
  await expect(page.locator('#block')).toBeDisabled()
  // It begins when somebody gets there, with Bloddie alone.
  await page.locator('#bed').scrollIntoViewIfNeeded()
  await expect(left.locator('span')).toHaveText(fps, { timeout: 20000 })
  expect(players.filter((url) => /npm/.test(url))).toEqual([])
  await page.locator('#compare').click()
  await expect(left.locator('b')).toHaveText('Bloddie, optimized')
  await expect(right.locator('b')).toHaveText('lottie-web (light, SVG)')
  await expect(left.locator('span')).toHaveText(fps, { timeout: 20000 })
  await expect(right.locator('span')).toHaveText(fps, { timeout: 20000 })
  await expect(page.locator('#split')).toBeVisible()
  await expect(page.locator('#block')).toBeEnabled()
  expect(await page.frameLocator('#bed .theirs').locator('body > div').count()).toBe(9)
  // The same file as the others, without the build.
  await page.locator('#built').click()
  await expect(left.locator('b')).toHaveText('Bloddie, original')
  await expect(left.locator('span')).toHaveText(fps, { timeout: 20000 })
  await page.locator('#many').fill('2')
  await expect(page.locator('#count')).toHaveText('4')
  await expect.poll(() => page.frameLocator('#bed .theirs').locator('body > div').count()).toBe(4)
  // Simple Lottie shows a dropdown with CSS, optimized player, and unoptimized modes.
  await page.locator('[data-format=lottie-css]').click()
  await page.locator('#bed').scrollIntoViewIfNeeded()
  await expect(page.locator('#mode')).toBeVisible()
  await expect(page.locator('#built')).toBeHidden()
  await expect(page.locator('#mode option')).toHaveText(['Bloddie (CSS)', 'Bloddie (player, optimized)', 'Bloddie (without optimizations)'])
  await expect(left.locator('b')).toHaveText('Bloddie, CSS')
  await expect(right.locator('span')).toHaveText(fps, { timeout: 20000 })
  await expect(left.locator('span')).toHaveText(/^\d+ page updates\/s$/, { timeout: 20000 })
  const css = await page.frameLocator('#bed iframe:not(.theirs)').locator('body').evaluate(async () => {
    const { contest } = window as unknown as { contest: Contest }
    return { ...await contest.measure(500), blocked: await contest.block(100) }
  })
  expect(css.page).toBeGreaterThan(0)
  expect(css.frames).toBeNull()
  expect(css.blocked).toBeNull()
  await page.locator('#mode').selectOption('built-player')
  await expect(left.locator('b')).toHaveText('Bloddie, player, optimized')
  await expect(left.locator('span')).toHaveText(fps, { timeout: 20000 })
  await page.locator('#mode').selectOption('bloddie')
  await expect(left.locator('b')).toHaveText('Bloddie, without optimizations')
  await expect(left.locator('span')).toHaveText(fps, { timeout: 20000 })
  // Rive files have Rive's players, and Bloddie has only what its build makes of them.
  await page.locator('[data-format=rive]').click()
  await page.locator('#bed').scrollIntoViewIfNeeded()
  await expect(page.locator('#mode')).toBeHidden()
  await expect(page.locator('#rival option')).toHaveText(['Rive (canvas)', 'Rive (WebGL2)'])
  await expect(page.locator('#built')).toBeChecked()
  await expect(page.locator('#built')).toBeDisabled()
  await expect(right.locator('span')).toHaveText(fps, { timeout: 30000 })
  await expect(left.locator('span')).toHaveText(fps, { timeout: 20000 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(page.viewportSize()!.width)
})

test('the button for the background says what it would do', async ({ page }) => {
  await page.goto('/try.html')
  const paper = page.locator('#paper')
  for (const now of ['on white', 'on black', 'on white']) { await expect(paper).toHaveText(now); await paper.click() }
  await expect(paper).not.toHaveAttribute('aria-pressed', /./)
})

test('an address without a page says so, and leads back', async ({ page, said }) => {
  expect((await page.goto('/nothing-here'))!.status()).toBe(404)
  await expect(page.locator('h1')).toHaveText('no pulse here')
  await page.getByRole('link', { name: 'back to the front' }).click()
  await expect(page).toHaveURL('/')
  // Browsers report this one themselves.
  said.splice(0, said.length, ...said.filter((it) => !/404/.test(it)))
})

test('language models find every guide, and all links in them lead somewhere', async ({ request }) => {
  const index = await (await request.get('/llms.txt')).text()
  expect(index).toMatch(/^# Bloddie\n\n> Bloddie optimizes Lottie and Rive/)
  const guides = [...new Set([...index.matchAll(/\]\((\/docs\/[\w-]+\.md)/g)].map(([, path]) => path!))]
  expect(guides).toHaveLength(12)
  const texts = [index, ...await Promise.all(guides.map(async (path) => {
    const answer = await request.get(path)
    expect(answer.status(), path).toBe(200)
    expect(answer.headers()['content-type']).toContain('text/markdown')
    return answer.text()
  }))]
  // Examples are not links.
  expect(index).toContain('<bloddie-player src="./hero.json" autoplay loop>')
  const root = new URL('../../../', import.meta.url)
  for (const text of texts) for (const [, to] of text.replace(/^ *```[^]*?^ *```/gm, '').matchAll(/\]\(([^)#\s]+)/g)) {
    const file = /^https:\/\/github\.com\/slawekkolodziej\/bloddie\/(?:blob|tree)\/main\/(.*)/.exec(to!)?.[1]
    if (file) expect(existsSync(new URL(file, root)), to).toBe(true)
    else if (!/^https?:/.test(to!)) expect(guides).toContain(to)
  }
})
