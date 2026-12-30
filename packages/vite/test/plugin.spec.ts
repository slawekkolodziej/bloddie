import { writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { apart } from './pixels.ts'
import { PLAYERS } from './players.ts'

const swapped = (page: Page) =>
  page.waitForFunction(() => {
    const stills = [...document.querySelectorAll<HTMLElement>('bloddie-player>img')]
    return stills.length > 0 && stills.every((still) => still.style.visibility === 'hidden')
  })

const wasm = (page: Page) => {
  const all: string[] = []
  page.context().on('request', (request) => {
    const name = /([a-z]+)-[\w-]+\.wasm$/.exec(request.url())?.[1]
    if (name) all.push(name)
  })
  return all
}

/** The first wasm file for `hero.json`, for `blur.json`, and all that `priority` downloads for that. */
const FILES = {
  engine: ['engine', 'engine', ['blur.json', 'engine.wasm', 'fx.wasm', 'gradients.wasm', 'original.wasm', 'outlines.wasm']],
  raster: ['drawings', 'all', ['all.wasm', 'blur.bin']],
  // Safari has no blur for it, so that page gets the rasterizer.
  canvas: ['clock', 'all', ['all.wasm', 'blur.bin']],
} as const

for (const player of PLAYERS) test.describe(player, () => {
const [moving, blurred, downloads] = FILES[player]
test.use({ baseURL: `http://localhost:${process.env.SERVER_PORT}/site/${player}/` })

for (const [width, scale] of [[1200, 1], [390, 1], [700, 2]] as const) {
  test(`the picture is where the animation will be, at ${width} px and ${scale}x`, async ({ browser, baseURL }) => {
    const of = async (javaScriptEnabled: boolean) => {
      const context = await browser.newContext({ baseURL: baseURL!, javaScriptEnabled, viewport: { width, height: 2600 }, deviceScaleFactor: scale })
      const page = await context.newPage()
      await page.goto('fits.html')
      if (javaScriptEnabled) await swapped(page)
      await page.waitForTimeout(300)
      return { context, page, shot: await page.screenshot() }
    }
    const still = await of(false)
    const live = await of(true)
    const { mean, visible } = await apart(live.page, still.shot, live.shot)
    expect(mean).toBeLessThan(0.5)
    expect(visible).toBeLessThan(0.002)
    await still.context.close()
    await live.context.close()
  })
}

test('nothing moves on the page, from the first picture to the running animation', async ({ page, browserName }) => {
  await page.addInitScript(() => {
    ;(window as any).shifts = 0
    if (PerformanceObserver.supportedEntryTypes.includes('layout-shift')) {
      new PerformanceObserver((list) => list.getEntries().forEach((entry: any) => ((window as any).shifts += entry.value))).observe({ type: 'layout-shift', buffered: true })
    }
  })
  await page.goto('moving.html', { waitUntil: 'commit' })
  const box = () => page.locator('p').boundingBox()
  const before = await box()
  await swapped(page)
  expect(await box()).toEqual(before)
  expect(before!.y).toBeGreaterThan(300)
  if (browserName === 'chromium') expect(await page.evaluate(() => (window as any).shifts)).toBe(0)
})

for (const name of ['frozen', 'shadow']) test(`no frame on the way from the picture to the animation shows neither or both: ${name}`, async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium tells about every frame')
  const session = await page.context().newCDPSession(page)
  const frames: Buffer[] = []
  session.on('Page.screencastFrame', ({ data, sessionId }) => {
    frames.push(Buffer.from(data, 'base64'))
    void session.send('Page.screencastFrameAck', { sessionId })
  })
  // The engine waits until somebody is watching.
  let start = () => {}
  const watching = new Promise<void>((done) => (start = done))
  await page.route('**/*.wasm', async (route) => {
    await watching
    await route.continue()
  })
  await page.goto(`${name}.html`, { waitUntil: 'commit' })
  await page.locator('p').waitFor()
  const still = await page.screenshot()
  await session.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 })
  await expect.poll(() => frames.length).toBeGreaterThan(0)
  const early = frames.length
  start()
  await swapped(page)
  await page.waitForTimeout(500)
  await session.send('Page.stopScreencast')
  expect(frames.length).toBeGreaterThan(early)
  const far = []
  for (const frame of frames) far.push(await apart(page, still, frame))
  if (process.env.DUMP) [still, ...frames].forEach((frame, i) => writeFileSync(`${process.env.DUMP}/${test.info().repeatEachIndex}-${i}.png`, frame))
  expect(far.filter(({ visible }) => visible > 0.002)).toEqual([])
})

test('however long the page is busy, the canvas is not seen before the picture is gone, and a style that a script gave it stays', async ({ page }) => {
  // As long as it is held, the page gets no frames after those of the worker.
  await page.addInitScript(() => {
    const frame = requestAnimationFrame
    const held: FrameRequestCallback[] = []
    window.requestAnimationFrame = (call) => ((window as any).free ? frame(call) : held.push(call))
    ;(window as any).release = () => { (window as any).free = true; held.forEach((call) => frame(call)) }
  })
  await page.goto('shadow.html', { waitUntil: 'commit' })
  await page.locator('p').waitFor()
  const still = await page.screenshot()
  await page.evaluate(async () => {
    await customElements.whenDefined('bloddie-player')
    const element = document.querySelector('bloddie-player')!
    const [canvas, image] = [element.shadowRoot!.querySelector('canvas')!, element.querySelector('img')!]
    canvas.style.opacity = '0.99'
    getComputedStyle(canvas).opacity
    canvas.style.transition = 'all 9s'
    // Right after the task in which the picture goes, before anything is painted.
    new MutationObserver(() => {
      let seen = 1
      for (let at: HTMLElement | null = canvas; at; at = at.parentElement) seen *= Number(getComputedStyle(at).opacity)
      ;(window as any).seen = [getComputedStyle(image).visibility, seen]
    }).observe(image, { attributes: true })
    await new Promise<void>((done) => element.player!.on('frame', () => done()))
  })
  await page.waitForTimeout(300)
  expect((await apart(page, still, await page.screenshot())).mean).toBeLessThan(0.1)
  await page.evaluate(() => (window as any).release())
  await swapped(page)
  expect(await page.evaluate(() => (window as any).seen)).toEqual(['hidden', 0.99])
  expect((await apart(page, still, await page.screenshot())).visible).toBe(0)
})

test('the animation runs after it has replaced the picture', async ({ page }) => {
  await page.goto('moving.html')
  await swapped(page)
  const a = await page.screenshot()
  await page.waitForTimeout(600)
  expect((await apart(page, a, await page.screenshot())).visible).toBeGreaterThan(0.005)
})

test('the ratio of the page comes before that of the file', async ({ page }) => {
  await page.goto('ratio.html')
  const size = () => page.locator('bloddie-player').boundingBox()
  const before = await size()
  expect(before!.width / before!.height).toBeCloseTo(3, 1)
  await swapped(page)
  expect(await size()).toEqual(before)
})

test('far below, no engine is loaded until somebody scrolls there', async ({ page }) => {
  const files = wasm(page)
  await page.goto('below.html')
  await page.waitForTimeout(1500)
  expect(files).toEqual([])
  await page.evaluate(() => scrollTo(0, 3000))
  await swapped(page)
  expect(files.sort()).toEqual(player === 'engine' ? ['engine', 'gradients', 'original', 'outlines'] : [moving])
})

for (const name of ['moving', 'priority']) {
  test(`who wants less motion sees the picture and loads no engine, until a script plays it: ${name}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL: baseURL!, reducedMotion: 'reduce' })
    const page = await context.newPage()
    const files = wasm(page)
    let workers = 0
    page.on('worker', () => workers++)
    await page.goto(`${name}.html`)
    await page.waitForTimeout(1500)
    expect([files, workers]).toEqual([[], 0])
    const still = await page.screenshot()
    await page.evaluate(() => document.querySelector('bloddie-player')!.play())
    await swapped(page)
    expect(files).toContain(name === 'moving' ? moving : blurred)
    await page.waitForTimeout(600)
    expect((await apart(page, still, await page.screenshot())).visible).toBeGreaterThan(0.005)
    await context.close()
  })
}

test('with less motion, a script that waits for the player gets it, and it shows the frame of the picture', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL: baseURL!, reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.goto('moving.html')
  await page.evaluate(() => customElements.whenDefined('bloddie-player'))
  const still = await page.screenshot()
  await page.evaluate(() => new Promise((done) => document.querySelector('bloddie-player')!.addEventListener('ready', done)))
  await swapped(page)
  await page.waitForTimeout(300)
  expect((await apart(page, still, await page.screenshot())).visible).toBeLessThan(0.002)
  // Who changes their mind gets the motion.
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.waitForTimeout(700)
  expect((await apart(page, still, await page.screenshot())).visible).toBeGreaterThan(0.005)
  await context.close()
})

test('another animation takes the place of the picture and brings its own size', async ({ page }) => {
  test.skip(player !== 'engine', 'the plugin leaves pages whose scripts do that to the engine')
  await page.goto('moving.html')
  await swapped(page)
  await page.evaluate(() => {
    const player = document.querySelector('bloddie-player')!
    player.removeAttribute('width')
    player.removeAttribute('height')
    player.src = { v: '5.7.0', fr: 30, ip: 0, op: 30, w: 300, h: 100, layers: [] }
  })
  await expect.poll(async () => { const box = await page.locator('bloddie-player').boundingBox(); return Math.round((box!.width / box!.height) * 10) }).toBe(30)
  expect(await page.locator('bloddie-player>img').count()).toBe(0)
})

test('speed is what the page says once the picture is gone', async ({ page }) => {
  await page.goto('speed.html')
  await swapped(page)
  const rate = await page.evaluate(async () => {
    const player = document.querySelector('bloddie-player')!.player!
    const seen: [number, number][] = []
    player.on('frame', (frame) => seen.push([performance.now(), frame]))
    await new Promise((done) => setTimeout(done, 700))
    const [a, b] = [seen[2]!, seen.at(-1)!]
    return ((b[1] - a[1]) / (b[0] - a[0])) * 1000 / player.info!.frameRate
  })
  expect(rate).toBeGreaterThan(0.4)
  expect(rate).toBeLessThan(0.6)
})

test('a loop that starts empty starts from its middle, and what plays once has no picture then', async ({ page }) => {
  await page.goto('late.html')
  const stills = await page.evaluate(() => [...document.querySelectorAll('bloddie-player')].map((player) => player.querySelector('img')?.dataset.still))
  expect(stills).toEqual(['90', undefined])
})

test('scripts get the same from an import', async ({ page }) => {
  await page.goto('script.html')
  await swapped(page)
  expect(await page.locator('img').evaluate((still) => getComputedStyle(still).objectFit)).toBe('cover')
})

test('priority starts all downloads in the head, each of them once', async ({ browser, baseURL }, info) => {
  // The server counts for each name, and the same page in other browsers and with other players is open meanwhile.
  const context = await browser.newContext({ baseURL: baseURL!, userAgent: `count ${info.testId} ${info.retry}` })
  const page = await context.newPage()
  const said: string[] = []
  page.on('console', (message) => said.push(message.text()))
  await page.goto('priority.html?count')
  await swapped(page)
  await page.waitForTimeout(500)
  const all: string[] = await (await page.request.get('/count')).json()
  const names = (paths: string[]) => paths.map((path) => path.replace(/.*\/|-[\w-]+(?=\.\w+$)/g, '')).filter((name) => /wasm|json|bin/.test(name)).sort()
  expect(names(all), all.join(' ')).toEqual(downloads)
  const script = await page.evaluate(() => document.querySelector('script')!.textContent!)
  expect(names([...script.matchAll(/"([^"]+)"/g)].map((url) => url[1]!))).toEqual(downloads)
  expect(said).toEqual([])
  await context.close()
})

test('priority does no harm where a policy forbids its script, or the downloads fail', async ({ page }) => {
  await page.goto('priority.html?strict')
  await expect.poll(() => page.evaluate(() => !!document.querySelector<any>('bloddie-player').player?.info)).toBe(true)
  // The first try of each fails, which is that of the page. The worker tries again.
  const seen = new Set<string>()
  await page.route(/(engine|all|clock|blur)-[^/]*$/, async (route) => {
    const url = route.request().url()
    if (seen.has(url)) return route.continue()
    seen.add(url)
    await route.abort()
  })
  await page.goto('priority.html')
  await swapped(page)
})
})
