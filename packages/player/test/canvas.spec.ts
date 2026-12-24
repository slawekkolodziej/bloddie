import { expect, file, test } from './helpers.ts'

test('follows its CSS size', async ({ stand, page }) => {
  await stand.open()
  await stand.add({ src: file() })
  const size = () => page.evaluate(() => [window.players[0]!.canvas.width, window.players[0]!.canvas.height])
  await expect.poll(size).toEqual([100, 100])
  await page.evaluate(() => {
    window.players[0]!.canvas.style.width = '240px'
    // WebKit forgets to report the resize if nothing else on the page changes with it.
    document.body.append('.')
  })
  await expect.poll(size).toEqual([240, 100])
  expect((await stand.pixel())[3]).toBe(255)
})

test('keeps within the pixel limits', async ({ stand, page }) => {
  await stand.open()
  await stand.add({ src: file(), maxPixels: 10_000 }, { size: 400 })
  await stand.waitFor('ready')
  await expect.poll(() => page.evaluate(() => window.players[0]!.canvas.width)).toBe(100)
})

test('a canvas sized by its attributes keeps its layout', async ({ browser, browserName }) => {
  test.skip(browserName === 'firefox', 'Playwright cannot change the pixel ratio of Firefox')
  const page = await browser.newPage({ deviceScaleFactor: 2 })
  await page.goto('/page')
  const boxes = await page.evaluate(async (src) => {
    const url = '/dist/index.js'
    const { Player, configure } = await import(url)
    configure({ workerUrl: '/fake/worker.js' })
    document.body.innerHTML = `
      <canvas width="120" height="60"></canvas>
      <div style="width:300px"><canvas width="120" height="60" style="width:100%"></canvas></div>
      <div style="width:300px"><canvas width="120" height="60" style="width:100%;aspect-ratio:3"></canvas></div>`
    const canvases = [...document.querySelectorAll('canvas')]
    for (const canvas of canvases) new Player(canvas, { src, autoplay: true, loop: true })
    await new Promise((resolve) => setTimeout(resolve, 1000))
    return canvases.map((canvas) => [canvas.clientWidth, canvas.clientHeight, canvas.width])
  }, file())
  expect(boxes).toEqual([
    [120, 60, 240],
    [300, 150, 600],
    [300, 100, 600],
  ])
  await page.close()
})

test('gets sharper when the pixel ratio changes', async ({ stand, page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium can change it on a live page')
  await stand.open()
  await stand.add({ src: file() })
  await expect.poll(() => page.evaluate(() => window.players[0]!.canvas.width)).toBe(100)
  const session = await page.context().newCDPSession(page)
  const scale = (deviceScaleFactor: number) =>
    // Emulation only fires media queries if the viewport changes as well.
    session.send('Emulation.setDeviceMetricsOverride', { width: 1200 + deviceScaleFactor, height: 720, deviceScaleFactor, mobile: false })
  await scale(2)
  await expect.poll(() => page.evaluate(() => window.players[0]!.canvas.width)).toBe(200)
  // Above maxPixelRatio nothing more is drawn.
  await scale(4)
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => window.players[0]!.canvas.width)).toBe(200)
})

test('frees framebuffers of animations nobody sees and repaints them on return', async ({ stand, page }) => {
  await stand.open()
  await page.evaluate(() => (document.body.style.height = '9000px'))
  await stand.add({ src: file({ op: 250 }) })
  await stand.waitFor('ready')
  await expect.poll(async () => (await stand.stats()).framebuffers).toBe(40_000)
  await stand.scroll(4000)
  await expect.poll(async () => (await stand.stats()).framebuffers, { timeout: 12_000 }).toBe(0)
  await page.evaluate(() => window.players[0]!.seek(99))
  await stand.scroll(0)
  await expect.poll(() => stand.frame()).toBe(99)
})

test('destroy frees everything and the canvas can be used again', async ({ stand, page }) => {
  await stand.open()
  await stand.add({ src: file(), autoplay: true, loop: true })
  await stand.waitFor('ready')
  await page.evaluate((src) => {
    const [player] = window.players
    player!.destroy()
    player!.play()
    player!.destroy()
    // What React's strict mode does: same canvas, right away.
    const next = new window.bloddie.Player(player!.canvas, { src })
    window.players[0] = next
  }, file({ ip: 33 }))
  await expect.poll(() => stand.frame()).toBe(33)
  expect(await stand.stats()).toMatchObject({ loaded: 1, framebuffers: 40_000 })
  await page.evaluate(() => window.players[0]!.destroy())
  expect(await stand.stats()).toMatchObject({ loaded: 0, visible: 0, playing: 0, framebuffers: 0 })
  await page.waitForTimeout(50)
  expect(await stand.during(300)).toEqual({ wakeups: 0, renders: 0 })
})

test('gives the memory of the engine back when no animation is left', async ({ stand, page }) => {
  await stand.open()
  await stand.add({ src: file() })
  await stand.waitFor('ready')
  await page.evaluate(() => window.players[0]!.destroy())
  await expect.poll(async () => (await stand.stats()).memory, { timeout: 14_000 }).toBe(0)
  await stand.add({ src: file({ ip: 5 }) }, { top: 100 })
  await expect.poll(() => stand.frame(1)).toBe(5)
})

test('two players on one canvas are refused', async ({ stand, page }) => {
  await stand.open()
  await stand.add({ src: file() })
  const message = await page.evaluate((src) => {
    try {
      new window.bloddie.Player(window.players[0]!.canvas, { src })
    } catch (error) {
      return (error as Error).message
    }
  }, file())
  expect(message).toContain('already has a player')
})

test('browsers without OffscreenCanvas transfer get bitmaps', async ({ stand, page }) => {
  await page.addInitScript(() => {
    delete (HTMLCanvasElement.prototype as Partial<HTMLCanvasElement>).transferControlToOffscreen
  })
  await stand.open()
  await stand.add({ src: file(), autoplay: true, loop: true })
  await stand.waitFor('ready')
  await expect.poll(() => stand.pixel()).toEqual([expect.any(Number), 100, 200, 255])
  expect(stand.requests).toContain('/dist/fallback.js')
})
