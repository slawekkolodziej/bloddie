import { expect, file, test } from './helpers.ts'

const heart = '/corpus/lottiefiles/shapes/ellipse.json'

test('nothing is requested until the canvas comes near the viewport', async ({ stand, page }) => {
  await stand.open({ real: true })
  const before = stand.requests.length
  await stand.add({ src: heart, autoplay: true }, { top: 5000 })
  await page.waitForTimeout(1500)
  expect(stand.requests.slice(before)).toEqual([])
  expect(page.workers()).toHaveLength(0)
  expect(await stand.stats()).toBeUndefined()

  // 200px below the fold is inside the default margin of 300px.
  const height = page.viewportSize()!.height
  await stand.scroll(5000 - height - 200)
  await expect.poll(() => stand.requests.slice(before)).toEqual(expect.arrayContaining(['/dist/worker.js', heart, '/dist/engine.wasm']))
})

test('a preloaded animation has its first frame ready but does not play', async ({ stand, page }) => {
  await stand.open()
  await stand.add({ src: file(), autoplay: true, loop: true }, { top: page.viewportSize()!.height + 100 })
  await stand.waitFor('ready')
  await expect.poll(async () => (await stand.stats()).renders).toBe(1)
  expect(await stand.during(300)).toEqual({ wakeups: 0, renders: 0 })
  expect(await stand.pixel()).toEqual([0, 100, 200, 255])
})

test('the same file on many canvases is downloaded once', async ({ stand }) => {
  await stand.open()
  for (let i = 0; i < 5; i++) await stand.add({ src: '/corpus/lottiefiles/shapes/ellipse.json' }, { top: i * 100 })
  for (let i = 0; i < 5; i++) await stand.waitFor('ready', i)
  expect(stand.requests.filter((path) => path.endsWith('ellipse.json'))).toHaveLength(1)
})

test('takes JSON text, objects and bytes', async ({ stand, page }) => {
  await stand.open()
  await stand.add({ src: file({ w: 1 }) })
  await stand.add({ src: ` ${JSON.stringify(file({ w: 2 }))}` })
  await page.evaluate((json) => {
    const bytes = new TextEncoder().encode(json)
    for (const src of [bytes, bytes.buffer]) {
      const canvas = document.body.appendChild(document.createElement('canvas'))
      const player = new window.bloddie.Player(canvas, { src })
      const index = window.players.push(player) - 1
      player.on('ready', (info) => window.events.push([index, 'ready', info]))
    }
  }, JSON.stringify(file({ w: 3 })))
  expect((await stand.waitFor('ready', 0)).width).toBe(1)
  expect((await stand.waitFor('ready', 1)).width).toBe(2)
  // The same buffer twice: it is copied, not taken away from the caller.
  expect((await stand.waitFor('ready', 2)).width).toBe(3)
  expect((await stand.waitFor('ready', 3)).width).toBe(3)
})

test('decodes images, also embedded ones, and skips broken ones', async ({ stand, page }) => {
  await stand.open()
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 400
    const context = canvas.getContext('2d')!
    context.fillStyle = 'rgb(9,8,7)'
    context.fillRect(0, 0, 400, 400)
    return canvas.toDataURL()
  })
  await stand.add({ src: file({ assets: [{ w: 100, h: 100, u: '', p: png }, { w: 1, h: 1, u: 'images/', p: 'missing.png' }] }) })
  const info = await stand.waitFor('ready')
  expect(info.warnings).toEqual([expect.stringContaining('Image 1 was skipped')])
  await expect.poll(() => stand.pixel()).toEqual([0, 8, 7, 255])
})

test('large images are made smaller when they would fill the memory together', async ({ stand, page }) => {
  await stand.open({ real: true })
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 4000
    const context = canvas.getContext('2d')!
    context.fillStyle = 'rgb(9,8,7)'
    context.fillRect(0, 0, 4000, 4000)
    return canvas.toDataURL()
  })
  const assets = Array.from({ length: 4 }, (_, i) => ({ id: `${i}`, w: 4000, h: 4000, u: '', p: png, e: 1 }))
  const still = (k: unknown) => ({ a: 0, k })
  const ks = { o: still(100), r: still(0), p: still([0, 0, 0]), a: still([0, 0, 0]), s: still([2.5, 2.5, 100]) }
  await stand.add({ src: file({ assets, layers: [{ ty: 2, refId: '3', ip: 0, op: 100, st: 0, ks }] }) })
  expect((await stand.waitFor('ready')).warnings).toEqual([])
  // Shown as large as before: it fills the canvas up to its corners.
  await expect.poll(() => stand.pixel(0, 0.98, 0.98)).toEqual([9, 8, 7, 255])
  // 244 MB of pixels.
  expect((await stand.stats()).memory).toBeLessThan(150e6)
})

test('commands given before loading are not lost', async ({ stand, page }) => {
  await stand.open()
  await stand.add({ src: file() }, { top: 3000 })
  await page.evaluate(() => window.players[0]!.seek(42))
  await stand.scroll(3000)
  await expect.poll(() => stand.frame()).toBe(42)
})

test('options that are left out come from the file', async ({ stand }) => {
  await stand.open()
  const src = file({ op: 30, fake: { settings: [1, 0, -2, 1] } })
  await stand.add({ src })
  await stand.add({ src, autoplay: false, loop: false, speed: 1 })
  const { settings } = await stand.waitFor('ready')
  expect(settings).toEqual({ autoplay: true, loop: true, speed: 2, direction: -1, bounce: true })
  await stand.waitFor('ready', 1)
  await expect.poll(() => stand.stats()).toMatchObject({ loaded: 2, playing: 1 })
})

test('importing on a server does nothing and does not fail', async () => {
  const [index, element] = ['../dist/index.js', '../dist/element.js']
  expect(Object.keys(await import(index)).sort()).toEqual(['Player', 'configure', 'stats'])
  expect(Object.keys(await import(element))).toEqual(['BloddiePlayer'])
})

test('works under a strict Content-Security-Policy', async ({ stand, page }) => {
  const violations: string[] = []
  page.on('console', (message) => /Content.Security.Policy/i.test(message.text()) && violations.push(message.text()))
  await page.goto('/page?strict')
  // page.evaluate is exempt from the policy, what it starts is not.
  await page.evaluate(async () => {
    const url = '/dist/index.js'
    window.bloddie = await import(url)
    window.players = []
    window.events = []
    window.bloddie.configure({ workerUrl: '/fake/worker.js?strict' })
  })
  await stand.add({ src: file(), autoplay: true })
  await stand.waitFor('ready')
  expect(violations).toEqual([])
})

test('works when the library comes from another origin', async ({ stand, page }) => {
  await page.goto('/page')
  await page.evaluate(async () => {
    const url = `http://127.0.0.1:${location.port}/dist/index.js`
    window.bloddie = await import(url)
    window.players = []
    window.events = []
  })
  await stand.add({ src: heart })
  await expect.poll(() => stand.requests).toEqual(expect.arrayContaining(['/dist/worker.js', '/dist/engine.wasm']))
})
