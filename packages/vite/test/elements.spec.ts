import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'
import { convertHere as convert } from '../../core/src/convert.ts'
import { ends, needsEngine, write } from '../../core/src/elements.ts'
import { base } from '../../core/src/styles.ts'
import { dataUri } from '../../core/src/prepare.ts'
import { mention } from '../../core/src/scripts.ts'
import { crossing } from './crossing.ts'
import { apart } from './pixels.ts'

/** Where the box is, from the middle of the element with this id, and how wide the picture is. */
const at = (page: Page, id: string) =>
  page.evaluate((id) => {
    const box = document.querySelector(`#${id} div div div svg`)!.parentElement!.getBoundingClientRect()
    const all = document.querySelector(`#${id}`)!.getBoundingClientRect()
    const picture = document.querySelector(`#${id}>div>div>div`)!.getBoundingClientRect()
    return { x: (box.left + box.right - all.left - all.right) / 2, y: (box.top + box.bottom - all.top - all.bottom) / 2, width: picture.width, height: all.height }
  }, id)

/** Stops everything at a time of its own clock. */
const stop = (page: Page, ms: number) =>
  page.evaluate((ms) => {
    for (const a of document.getAnimations() as CSSAnimation[]) {
      if (a.animationName === 'bloddie-seen') continue
      a.pause()
      a.currentTime = ms
    }
  }, ms)

test('a page with nothing but CSS animations loads nothing for them', async ({ page }) => {
  const all: string[] = []
  page.on('request', (request) => all.push(request.url().replace(/.*\//, '')))
  await page.goto('css/plain.html')
  await page.waitForTimeout(700)
  expect(all).toEqual(['plain.html'])
  expect(await page.locator('script').count()).toBe(0)
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBeGreaterThan(1)
})

test('it is where the player would draw it, for every fit and align and size', async ({ page }) => {
  await page.goto('css/plain.html')
  // The file is 200 by 100 and moves the box from 20 to 180, in the middle of its height.
  const time = [[0, -80], [1000, 0], [1999.9, 80]] as const
  const boxes = { wide: [500, 100, 200, 0], tall: [100, 300, 100, 100], cover: [100, 300, 600, 250], none: [300, 300, 200, 0], down: [100, 100, 100, 0] } as const
  for (const [ms, x] of time) {
    await stop(page, ms)
    for (const [id, [, height, width, shift]] of Object.entries(boxes)) {
      const is = await at(page, id)
      const k = width / 200
      expect(is.width, id).toBeCloseTo(width, 0)
      expect(is.height, id).toBe(height)
      // Only `cover` has room to the side and `tall` below, and both are aligned to the end.
      expect(Math.abs(is.x - (x * k - (id === 'cover' ? shift : 0))), `${id} at ${ms}`).toBeLessThan(0.6)
      expect(Math.abs(is.y - (id === 'tall' ? (height - 50) / 2 : 0)), `${id} at ${ms}`).toBeLessThan(0.6)
    }
  }
})

test('it takes the room that the player would take, wherever it is', async ({ page }) => {
  await page.goto('css/layout.html')
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll<any>('bloddie-player:not([data-css])')].every((each) => each.player?.info))).toBe(true)
  const sizes = await page.evaluate(() => [...document.querySelectorAll('section')].map((section) => [...section.querySelectorAll('bloddie-player')].map((each) => [each.getBoundingClientRect().width, each.getBoundingClientRect().height].map(Math.round))))
  expect(sizes.length).toBe(6)
  for (const [css, engine] of sizes) expect(css).toEqual(engine)
})

test('it can be hidden', async ({ page }) => {
  await page.goto('css/plain.html')
  await page.evaluate(() => (document.querySelector<HTMLElement>('#wide')!.hidden = true))
  await expect(page.locator('#wide')).toBeHidden()
})

test('loops, speed and direction are those of the player', async ({ page }) => {
  await page.goto('css/plain.html')
  const timing = (id: string) => page.evaluate((id) => {
    const t = document.querySelector(`#${id} div div div svg`)!.parentElement!.getAnimations()[0]!.effect!.getComputedTiming()
    return [t.duration, t.iterations, t.direction, t.fill]
  }, id)
  expect(await timing('wide')).toEqual([2000, Infinity, 'normal', 'both'])
  // Three times there and back, twice as fast.
  expect(await timing('bounce')).toEqual([1000, 6, 'alternate-reverse', 'both'])
  expect(await timing('part')).toEqual([1000, Infinity, 'normal', 'both'])
  await stop(page, 6000)
  expect((await at(page, 'bounce')).x).toBeCloseTo(80, 0)
})

test('out of sight nothing plays, and what ends waits until it is seen', async ({ page, browserName }) => {
  test.skip(browserName === 'firefox', 'Firefox has no view timelines, so there it only draws nothing')
  await page.goto('css/below.html')
  await page.waitForTimeout(1500)
  const x = async (id: string) => (await at(page, id)).x
  expect(await x('once')).toBeCloseTo(-80, 0)
  await page.evaluate(() => document.querySelector('#once')!.scrollIntoView())
  await page.waitForTimeout(700)
  expect(await x('once')).toBeGreaterThan(-79)
  const top = await x('top')
  await page.waitForTimeout(500)
  expect(await x('top')).toBe(top)
  await expect.poll(() => x('once')).toBeCloseTo(80, 0)
})

test('who wants less motion sees it stand still where there is something to see', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL: baseURL!, reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.goto('css/plain.html')
  expect((await at(page, 'wide')).x).toBeCloseTo(0, 0)
  expect((await at(page, 'bounce')).x).toBeCloseTo(80, 0)
  await page.waitForTimeout(300)
  expect((await at(page, 'wide')).x).toBeCloseTo(0, 0)
  await page.evaluate(() => document.querySelector('#ignore')!.scrollIntoView())
  await page.waitForTimeout(100)
  const before = await at(page, 'ignore')
  await page.waitForTimeout(300)
  expect((await at(page, 'ignore')).x).not.toBe(before.x)
  await context.close()
})

test('next to animations that need the engine it stays as it is', async ({ page }) => {
  await page.goto('css/mixed.html')
  await expect.poll(() => page.evaluate(() => !!document.querySelector<any>('#engine').player?.info)).toBe(true)
  expect(await page.evaluate(() => ['wide', 'engine', 'script', 'asked', 'once'].map((id) => document.querySelector(`#${id}`)!.hasAttribute('data-css')))).toEqual([true, false, false, false, false])
  await stop(page, 1000)
  const wide = await at(page, 'wide')
  expect(wide.width).toBe(200)
  expect(Math.abs(wide.x)).toBeLessThan(0.5)
})

test('the player on the same page does not make it start again', async ({ page }) => {
  // A script that comes late finds everything moving already.
  await page.route('**/*.js', async (route) => {
    await page.waitForFunction(() => document.getAnimations().some((a) => /_k0$/.test((a as CSSAnimation).animationName) && Number(a.currentTime) > 100))
    await page.evaluate(() => ((window as any).before ??= document.getAnimations().filter((a) => a.constructor === CSSAnimation && /_k/.test((a as CSSAnimation).animationName))))
    await route.continue()
  })
  await page.goto('css/mixed.html')
  await expect.poll(() => page.evaluate(() => !!document.querySelector<any>('#engine').player?.info)).toBe(true)
  const [before, same] = await page.evaluate(() => {
    const all = new Set(document.getAnimations())
    return [(window as any).before.length, (window as any).before.filter((a: Animation) => all.has(a)).length]
  })
  expect(before).toBeGreaterThan(0)
  expect(same).toBe(before)
})

test('an import gets elements if it asks for them', async ({ page }) => {
  await page.goto('css/script.html')
  await expect.poll(() => page.locator('#here div div div svg').count()).toBe(1)
  expect(await page.locator('#here canvas').count()).toBe(0)
  await stop(page, 1000)
  expect((await at(page, 'here>*')).width).toBe(300)
})

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`an import without autoplay stands still on the frame that the player starts with, with ${reducedMotion}`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL: baseURL!, reducedMotion })
    const page = await context.newPage()
    await page.goto('css/stands.html')
    await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('bloddie-player:not([data-css])')].filter((it) => (it as any).player?.info).length)).toBe(3)
    // Which goes back to where `play()` starts.
    await page.evaluate(() => document.querySelectorAll('bloddie-player:not([data-css])').forEach((it) => (it as any).stop()))
    await page.waitForTimeout(500)
    const all = page.locator('bloddie-player')
    for (const [i, x] of [-80, 80, 80].entries()) {
      expect((await at(page, `here>:nth-child(${i * 2 + 1})`)).x).toBeCloseTo(x, 0)
      expect((await apart(page, await all.nth(i * 2).screenshot(), await all.nth(i * 2 + 1).screenshot())).visible, `${i}`).toBeLessThan(0.01)
    }
    expect(await page.evaluate(() => document.getAnimations().filter((it) => (it as CSSAnimation).animationName !== 'bloddie-seen' && it.playState === 'running').length)).toBe(0)
    await context.close()
  })
}

test('development shows what a build makes of an animation', async ({ page }, info) => {
  await page.goto('css/script.html')
  const built = await page.locator('#here').innerHTML()
  const root = info.outputPath('site') + '/'
  mkdirSync(root, { recursive: true })
  const put = (name: string, text: string) => writeFileSync(root + name, text)
  const inputs = new URL('.site/css/', import.meta.url)
  for (const name of ['crossing.json', 'css.js', 'script.html']) put(name, readFileSync(new URL(name, inputs), 'utf8'))
  put('tags.html', '<bloddie-player id="asked" src="crossing.json" autoplay loop render="css"></bloddie-player><bloddie-player id="other" src="crossing.json" autoplay loop></bloddie-player>')
  const { default: bloddie } = (await import('../dist/index.js' as string)) as typeof import('../src/index.ts')
  // Playwright's Firefox does not survive the WebSocket for hot reloads.
  const server = await createServer({ root, configFile: false, logLevel: 'error', cacheDir: root + 'cache', server: { host: '127.0.0.1', port: 0, watch: null, ws: false, hmr: false }, plugins: [bloddie()] })
  try {
    await server.listen()
    const [url] = server.resolvedUrls!.local
    await page.goto(url + 'script.html')
    await expect.poll(() => page.locator('#here').innerHTML()).toBe(built)
    await page.goto(url + 'tags.html')
    for (const id of ['asked', 'other']) expect(await page.evaluate((id) => document.getElementById(id)!.getAnimations({ subtree: true }).length, id)).toBeGreaterThan(0)
    // An edited file is another one.
    const before = await page.locator('#asked').innerHTML()
    put('crossing.json', JSON.stringify({ ...crossing, fr: crossing.fr / 2 }))
    await page.goto(url + 'tags.html')
    expect(await page.locator('#asked').innerHTML()).not.toBe(before)
  } finally {
    await server.close()
  }
})

test('what leaves the picture stays one thing', async () => {
  const { elements, elementsProblem } = await convert(readFileSync(new URL('../example/cards.json', import.meta.url)), { elements: [] })
  expect(elementsProblem).toBeUndefined()
  expect(elements!.count).toBe(4)
})

test('round windows, still and moving, and colors that mix look as the engine draws them', async ({ page }) => {
  const file = readFileSync(new URL('../example/windows.json', import.meta.url))
  const { elements } = await convert(file, { elements: [] })
  // Firefox moves nothing behind these without the main thread.
  expect(elements!.css).not.toMatch(/mask|clip-path/)
  const html = write(elements!, { loop: '' })
  const styles = [base, elements!.css]
  const show = (inside: string) => page.setContent(`<!doctype html><style>body{margin:0;width:400px}img{display:block;width:400px}${styles.join('')}</style>${inside}`)
  await page.setViewportSize({ width: 400, height: 400 })
  // The discs are over each other in the second.
  for (const frame of [0, 45, 100]) {
    await show(`<bloddie-player data-css>${html}</bloddie-player>`)
    // There is nothing to stop until it is drawn for the first time.
    await page.waitForFunction(() => document.getAnimations().length > 5)
    await stop(page, (frame / 60) * 1000)
    await page.waitForTimeout(100)
    const moving = await page.screenshot()
    await show(`<img src="${dataUri((await convert(file, { still: { frame } })).still!.svg)}">`)
    expect((await apart(page, moving, await page.screenshot())).visible, `frame ${frame}`).toBeLessThan(0.01)
  }
})

test('eyes that blink are round while they are open, although they are widest when shut', async ({ page }) => {
  const at = (t: number, s: number[]) => ({ t, s, h: 1 })
  const disc = (x: number) => ({ ty: 'el', p: { a: 0, k: [x, 0] }, s: { a: 0, k: [30, 40] } })
  const eyes = {
    ty: 4, ip: 0, op: 60, st: 0,
    ks: { p: { a: 0, k: [70, 40] }, s: { a: 1, k: [at(0, [100, 100]), at(30, [110, 8]), at(36, [100, 100])] } },
    shapes: [{ ty: 'gr', it: [disc(-40), disc(40), { ty: 'fl', c: { a: 0, k: [0, 0, 0] }, o: { a: 0, k: 100 } }, { ty: 'tr' }] }],
  }
  const file = Buffer.from(JSON.stringify({ w: 1000, h: 1000, fr: 60, ip: 0, op: 60, layers: [eyes] }))
  const { elements } = await convert(file, { elements: [] })
  const show = (inside: string) => page.setContent(`<!doctype html><style>body{margin:0;width:2000px;height:160px;overflow:hidden}img{display:block;width:2000px}${base}${elements!.css}</style>${inside}`)
  await page.setViewportSize({ width: 280, height: 160 })
  await show(`<bloddie-player data-css>${write(elements!, { loop: '' })}</bloddie-player>`)
  await page.waitForFunction(() => document.getAnimations().some((a) => (a as CSSAnimation).animationName !== 'bloddie-seen'))
  await stop(page, 100)
  await page.waitForTimeout(100)
  const moving = await page.screenshot()
  await show(`<img src="${dataUri((await convert(file, { still: { frame: 6 } })).still!.svg)}">`)
  expect((await apart(page, moving, await page.screenshot())).visible).toBeLessThan(0.002)
})

test('what the engine is needed for', () => {
  const file = { loops: 1, speed: 1, bounce: false }
  const loop = { autoplay: '', loop: '' }
  expect(needsEngine({ ...loop, fit: 'cover', align: '0 1', speed: '2', bounce: '', segment: '10,60' })).toBeUndefined()
  for (const other of [{ autoplay: undefined }, { fit: 'fill' }, { segment: 'intro' }, { 'frame-rate': '12' }, { onloop: 'x()' }, { speed: '0' }]) expect(needsEngine({ ...loop, ...other })).toBeTruthy()
  expect([ends(loop, file), ends({}, file), ends({ loop: '3' }, file), ends({ loop: 'false' }, { ...file, loops: 0 }), ends({}, { ...file, loops: 0 })]).toEqual([false, true, true, true, false])
  expect(mention({ code: `document.querySelector('.hero').play()` }, { class: 'big hero' })?.name).toBe('hero')
  expect(mention({ code: `$("#hero-2") + 'heroes'` }, { id: 'hero', class: 'hero' })?.name).toBeUndefined()
})
