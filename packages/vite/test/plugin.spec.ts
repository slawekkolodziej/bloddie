import { writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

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

/** How far two screenshots are apart: the mean over all channels, and the part of pixels that differ visibly. */
const apart = (page: Page, a: Buffer, b: Buffer) =>
  page.evaluate(
    async (sources) => {
      const [a, b] = await Promise.all(
        sources.map(async (source) => {
          const image = new Image()
          image.src = 'data:image/png;base64,' + source
          await image.decode()
          const context = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height }).getContext('2d')!
          context.drawImage(image, 0, 0)
          return context.getImageData(0, 0, image.width, image.height)
        }),
      )
      if (a!.width !== b!.width || a!.height !== b!.height) return { mean: 255, visible: 1 }
      let sum = 0
      let visible = 0
      for (let i = 0; i < a!.data.length; i += 4) {
        const d = [0, 1, 2].map((c) => Math.abs(a!.data[i + c]! - b!.data[i + c]!))
        sum += d[0]! + d[1]! + d[2]!
        if (Math.max(...d) > 48) visible++
      }
      return { mean: sum / (a!.data.length * 0.75), visible: visible / (a!.data.length / 4) }
    },
    [a.toString('base64'), b.toString('base64')],
  )

for (const [width, scale] of [[1200, 1], [390, 1], [700, 2]] as const) {
  test(`the picture is where the animation will be, at ${width} px and ${scale}x`, async ({ browser, baseURL }) => {
    const of = async (javaScriptEnabled: boolean) => {
      const context = await browser.newContext({ baseURL: baseURL!, javaScriptEnabled, viewport: { width, height: 2600 }, deviceScaleFactor: scale })
      const page = await context.newPage()
      await page.goto(scale > 1 ? 'dense.html' : 'fits.html')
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

test('no frame on the way from the picture to the animation shows neither or both', async ({ page, browserName }) => {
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
  await page.route('**/lean-*.wasm', async (route) => {
    await watching
    await route.continue()
  })
  await page.goto('frozen.html', { waitUntil: 'commit' })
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

test('far below, only the picture is loaded until somebody scrolls there', async ({ page }) => {
  const modules = wasm(page)
  await page.goto('below.html')
  await page.waitForTimeout(1500)
  expect(modules).toEqual([])
  expect(await page.evaluate(() => !!customElements.get('bloddie-player'))).toBe(false)
  await page.evaluate(() => scrollTo(0, 3000))
  await swapped(page)
  expect(modules.sort()).toEqual(['binary', 'lean'])
})

test('who wants less motion sees the picture and loads no engine, until play() asks for it', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL: baseURL!, reducedMotion: 'reduce' })
  const page = await context.newPage()
  const modules = wasm(page)
  await page.goto('moving.html')
  await page.waitForTimeout(1500)
  expect(modules).toEqual([])
  await page.evaluate(() => document.querySelector<any>('bloddie-player').play())
  await swapped(page)
  expect(modules.length).toBe(2)
  await context.close()
})

test('compiled files and others share one worker and one engine', async ({ page }) => {
  const modules = wasm(page)
  let workers = 0
  page.on('worker', () => workers++)
  await page.goto('both.html')
  expect(await page.locator('bloddie-player').evaluateAll((all) => all.map((each) => /\.\w+/.exec(each.getAttribute('src')!.replace(/.*\//, ''))![0]))).toEqual(['.blo', '.json'])
  await swapped(page)
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<any>('bloddie-player')].every((player) => player.player?.info))).toBe(true)
  expect(workers).toBe(1)
  expect(modules.filter((name) => name === 'lean' || name === 'engine').length).toBe(1)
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
  // The server counts for each browser by its name.
  const context = await browser.newContext({ baseURL: baseURL!, userAgent: `count ${info.project.name} ${info.retry}.${info.repeatEachIndex}` })
  const page = await context.newPage()
  const early = async () => [...(await page.content()).matchAll(/([a-z]+)-[\w-]+(\.\w+)"/g)].map((name) => name[1]! + name[2]!).filter((name) => /wasm|blo/.test(name))
  const said: string[] = []
  page.on('console', (message) => said.push(message.text()))
  await page.goto('priority.html?count')
  await swapped(page)
  expect((await early()).sort()).toEqual(['binary.wasm', 'hero.blo', 'lean.wasm'])
  await page.waitForTimeout(500)
  const all: string[] = await (await page.request.get('/count')).json()
  expect(all.filter((path) => /wasm|blo/.test(path)).length, all.join(' ')).toBe(3)
  expect(said).toEqual([])
  // Which core it will be depends on what else is near the viewport.
  await page.goto('mixed.html')
  expect((await early()).sort()).toEqual(['binary.wasm', 'hero.blo'])
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<any>('bloddie-player')].every((player) => player.player?.info))).toBe(true)
  await context.close()
})

test('priority does no harm where a policy forbids its script, or the downloads fail', async ({ page }) => {
  await page.goto('priority.html?strict')
  await expect.poll(() => page.evaluate(() => !!document.querySelector<any>('bloddie-player').player?.info)).toBe(true)
  // The first try of each fails, which is that of the page. The worker tries the other core then.
  const seen = new Set<string>()
  await page.route(/(lean|binary|hero)-[^/]*$/, async (route) => {
    const url = route.request().url()
    if (seen.has(url)) return route.continue()
    seen.add(url)
    await route.abort()
  })
  await page.goto('priority.html')
  await swapped(page)
})
